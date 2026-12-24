export const PREFIX='/cj-unified-loader-test/v1/loras';
export const libraryEvents=new EventTarget();
export function notifyLibraryChanged(detail={}){
 libraryEvents.dispatchEvent(new CustomEvent('changed',{detail}));
 if(detail.moves?.length&&typeof window!=='undefined')
  window.dispatchEvent(new CustomEvent('chuangjie-lora-moved',{detail:{moves:detail.moves}}));
}

export function canOrganize(preview){
 return Boolean(typeof preview?.token==='string'&&preview.token.trim()&&Array.isArray(preview.items)&&
  preview.items.some(row=>row.status==='ready')&&preview.items.every(row=>['ready','unchanged'].includes(row.status)));
}

// Share a single transaction across nodes in this browser window.
let automaticRun=null;
export function autoOrganize(service){
 if(automaticRun)return automaticRun;
 automaticRun=(async()=>{
  const preview=await service.organizePreview();
  if(!Array.isArray(preview.items))throw Error('自动整理未能读取文件状态');
  const conflict=preview.items.find(row=>row.status==='blocked');
  if(conflict)return {conflict:true,error:conflict.error||'文件冲突'};
  if(!canOrganize(preview))return {moves:[]};
  const result=await service.organize(preview.token);
  if(result.moves?.length)notifyLibraryChanged(result);
  return result;
 })().finally(()=>{automaticRun=null});
 return automaticRun;
}

export function organizeAttachments(row){
 const paths=value=>Array.isArray(value)?value.filter(path=>typeof path==='string'&&path.length):[];
 return {companions:paths(row?.companions),preserved:paths(row?.preserved)};
}

export function createClient(fetcher=(...args)=>fetch(...args)){
 async function request(path,options={}){
  const response=await fetcher(PREFIX+path,{credentials:'same-origin',...options});
  let body;
  try{body=await response.json()}catch{body={}}
  if(!response.ok)throw Object.assign(Error(body.error||(response.status===404?'找不到创界 LoRA 资料服务，请检查插件是否已启用并重启 ComfyUI。':'读取或保存资料失败，请重试')),{status:response.status});
  return body;
 }
 const post=(path,body)=>request(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 async function uploadCover(cover){
  if(typeof cover==='string'&&cover.startsWith('data:')){
   const match=/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(cover);
   if(!match)throw Error('封面格式无效，请重新选择');
   const bytes=Uint8Array.from(atob(match[2]),char=>char.charCodeAt(0));
   return (await request('/covers',{method:'POST',headers:{'Content-Type':match[1]},body:bytes})).cover;
  }
  return cover||null;
 }
 async function readLibrary(refresh=false){
   const items=[],seen=new Set();let categories=[],offset=0,total=null;
   do{
    const page=await request(`/library?scope=lora&offset=${offset}&limit=200${refresh&&offset===0?'&refresh=1':''}`);
    if(!Array.isArray(page.items)||!Array.isArray(page.categories)||!Number.isInteger(page.total)||page.total<0)throw Error('资料服务响应无效，请刷新');
    if(total!==null&&page.total!==total)throw Error('资料库分页发生变化，请刷新后重试');
    categories=page.categories;total=page.total;
    if(!page.items.length&&offset<total)throw Error('资料库分页发生变化，请刷新后重试');
    for(const item of page.items){
     if(typeof item?.file!=='string'||seen.has(item.file))throw Error('资料库分页发生变化，请刷新后重试');
     seen.add(item.file);
    }
    if(offset+page.items.length>total)throw Error('资料库分页发生变化，请刷新后重试');
    items.push(...page.items);offset+=page.items.length;
   }while(offset<total);
   return {items,categories};
 }
 const fingerprint=library=>JSON.stringify({items:library.items.map(i=>[i.file,i.revision,i.missing]),categories:library.categories.map(c=>[c.id,c.revision])});
 return {
  deleteCategory:category=>post('/delete-empty-category',{id:category.id,revision:category.revision}),
  deleteLora:asset=>post('/delete-lora-file',{file:asset.file,revision:asset.revision}),
  openFolder:file=>post('/folder',{file}),
  organizePreview:()=>post('/organize-preview',{}),
  async organize(token){
   if(typeof token!=='string'||!token.trim())throw Error('请重新预览后再整理');
   return post('/organize',{token});
  },
  async library(refresh=false){
   const first=await readLibrary(refresh);
   if(first.items.length<=200)return first;
   // The existing API has no snapshot token. Require two matching reads before
   // reconciling a paginated catalog, including equal-count add/remove changes.
   const latest=await readLibrary();
   if(fingerprint(first)!==fingerprint(latest))throw Error('资料库分页发生变化，请刷新后重试');
   return latest;
  },
  async save(asset,draft,categories){
   if(draft.name.length>256||draft.note.length>32000||draft.trigger.length>8192)throw Error('共享资料限名称 256、备注 32000、触发词 8192 字符；当前输入已保留。');
   let selected=[...(asset.categories||[])];
   if(Object.hasOwn(draft,'categoryId')){
    const id=draft.categoryId;
    const changed=Object.hasOwn(draft,'categoryChanged')?draft.categoryChanged:id!==(asset.categories?.[0]||'');
    if(changed){
     if(id&&!categories.some(c=>c.scope==='lora'&&c.id===id))throw Object.assign(Error('所选分类已不存在，请读取最新资料后重新选择'),{status:400});
     selected=id?[id]:[];
    }
   }else{
   const hierarchical=Object.hasOwn(draft,'subcat');
   const model=draft.cat.trim(),style=hierarchical?draft.subcat.trim():'';
   const changed=hierarchical?(model!==(asset.modelCat??(asset.cat==='未分类'?'':asset.cat))||style!==(asset.subcat||'')):draft.cat!==asset.cat;
   if(changed){
    if(model.length>128||style.length>128)throw Error('分类和子分类各限 128 字符');
    if(style&&!model)throw Error('请先填写分类，再填写子分类');
    if(!model||(!hierarchical&&model==='未分类'))selected=[];
    else{
     async function ensure(name,parent){
      let category=categories.find(c=>c.scope==='lora'&&c.parent===parent&&c.name===name);
      if(!category){category=await post('/category',{scope:'lora',name,parent,revision:0});categories.push(category)}
      return category;
     }
     let category=await ensure(model,null);
     if(style)category=await ensure(style,category.id);
     selected=[category.id];
    }
   }
   }
   const cover=await uploadCover(draft.cover);
   return post('/lora',{file:asset.file,name:draft.name,notes:draft.note,trigger:draft.trigger,
    categories:selected,cover:cover||null,revision:asset.revision,
    strength_model:asset.defaultModel??1,strength_clip:asset.defaultClip??1});
  },
  async saveCategory(category,draft,categories=[]){
   const name=draft.name.trim(),parent=category?category.parent:(draft.parent??null);
   if(!name||name.length>128)throw Error('分类名称须为 1 至 128 字符');
   if(parent!==null&&!categories.some(c=>c.scope==='lora'&&c.id===parent))throw Error('上级分类已不存在，请刷新后重试');
   if(categories.some(c=>c.scope==='lora'&&c.parent===parent&&c.name===name&&c.id!==category?.id))throw Error('同一目录已有同名分类，请使用其他名称');
   const cover=await uploadCover(draft.cover);
   return post('/category',{...(category?{id:category.id}:{}),scope:'lora',parent,name,cover,revision:category?.revision??0});
  },
 };
}

export const client=createClient();
