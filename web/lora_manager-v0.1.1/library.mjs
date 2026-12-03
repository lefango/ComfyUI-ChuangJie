export const PREFIX='/cj-unified-loader-test/v1/loras';
export const libraryEvents=new EventTarget();
export const notifyLibraryChanged=()=>libraryEvents.dispatchEvent(new Event('changed'));

export function createClient(fetcher=(...args)=>fetch(...args)){
 async function request(path,options={}){
  const response=await fetcher(PREFIX+path,{credentials:'same-origin',...options});
  let body;
  try{body=await response.json()}catch{body={}}
  if(!response.ok)throw Object.assign(Error(body.error||(response.status===404?'请先启用创界集成控制台的 LoRA 资料服务':'读取或保存资料失败，请重试')),{status:response.status});
  return body;
 }
 const post=(path,body)=>request(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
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
   let cover=draft.cover;
   if(typeof cover==='string'&&cover.startsWith('data:')){
    const match=/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(cover);
    if(!match)throw Error('封面格式无效，请重新选择');
    const bytes=Uint8Array.from(atob(match[2]),char=>char.charCodeAt(0));
    const uploaded=await request('/covers',{method:'POST',headers:{'Content-Type':match[1]},body:bytes});
    cover=uploaded.cover;
   }
   return post('/lora',{file:asset.file,name:draft.name,notes:draft.note,trigger:draft.trigger,
    categories:selected,cover:cover||null,revision:asset.revision,
    strength_model:asset.defaultModel??1,strength_clip:asset.defaultClip??1});
  },
 };
}

export const client=createClient();
