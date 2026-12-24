import {seeds} from './seeds.mjs';
import {restoreState,serializeState,copyTriggers,moveEntry,setEnabled,assetFor,reconcileLibrary,categoryPath,libraryPage,applyMoves} from './live_state.mjs';
import {client,PREFIX,libraryEvents,notifyLibraryChanged,canOrganize,organizeAttachments,autoOrganize} from './library.mjs';
import {markup} from './template.mjs';

export function mountView(root,initial,onChange,onResize){
 root.innerHTML=markup;
 const $=id=>root.getElementById(id);
 const escapeText=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let data=restoreState(initial),disposed=false,filter='',editing=null,editingAsset=null,drag=null;
 let coverDraft,coverRequest=0,loadRequest=0,categories=[],copyTimer,busy=false,loading=0;
 let editingKind='lora',categoryParent=null,categoryChanged=false;
 let preview=null,previewRequest=0,organizing=false,folderRequest=0,folderPath='';
 const asset=id=>assetFor(data,id);
 const chain=()=>data.entries;
 function save(){if(!disposed)onChange(serializeState(data))}
 const note=root.querySelector('.batch-note');
 note.textContent='各节点共享 LoRA 资料库。当前节点单独保存启停、顺序和强度。';
 const createCategory=document.createElement('button');createCategory.id='createCategory';createCategory.textContent='创建分类';
 $('done').before(createCategory);
 const navigation=document.createElement('nav');navigation.className='library-navigation';navigation.id='libraryNavigation';navigation.setAttribute('aria-label','分类导航');
 $('search').before(navigation);
 const libraryStatus=document.createElement('small');libraryStatus.id='libraryStatus';libraryStatus.setAttribute('role','status');
 $('library').querySelector('.dialoghead').after(libraryStatus);
 const editStatus=document.createElement('small');editStatus.id='editStatus';editStatus.setAttribute('role','status');
 $('filename').after(editStatus);
 const reloadDraft=document.createElement('button');reloadDraft.id='reloadDraft';reloadDraft.type='button';
 reloadDraft.textContent='读取最新资料，保留草稿';reloadDraft.hidden=true;editStatus.after(reloadDraft);
 const deleteButton=document.createElement('button');deleteButton.id='deleteAsset';deleteButton.type='button';
 deleteButton.style.color='#ffaaaa';$('cancel').after(deleteButton);
 function feedback(message){if(!disposed)libraryStatus.textContent=message}
 function photo(id,custom=asset(id)?.cover){
  const item=asset(id),legacyId=item?.legacy?Number(id.split(':')[1]):-1;
  const source=custom?(custom.startsWith('data:')?custom:PREFIX+'/covers/'+custom):(legacyId>=0&&seeds[legacyId]?.[4]?new URL('./covers/'+seeds[legacyId][4]+'.jpg',import.meta.url).href:null);
  return source?'<img alt="" src="'+escapeText(source)+'">':'<span class="cover">无封面</span>';
 }
 function weight(item,key,label){
  const n=item[key].toFixed(2);
  return '<label class="weight"><span>'+label+'</span><input aria-label="'+label+'滑块" data-weight="'+key+'" type="range" min="-2" max="2" step=".01" value="'+n+'"><input aria-label="'+label+'精确值" data-weight="'+key+'" type="number" min="-100" max="100" step=".01" value="'+n+'"></label>';
 }
 const missingText=item=>item.legacy?'旧示例未关联':item.missing?'文件缺失':'';
 function render(){
  if(disposed)return;
  const visible=chain().filter(item=>item.on);
  $('count').textContent=String(visible.length).padStart(2,'0');$('summary').textContent=visible.length+' 项启用';
  $('stack').innerHTML=visible.map((item,index)=>{
   const a=asset(item.id);
   return '<article class="card" data-id="'+escapeText(item.id)+'"><button class="grip" aria-label="调整第 '+(index+1)+' 项顺序" title="拖动排序，或用上下方向键">⠿</button>'+photo(item.id)+'<div><div class="row spread"><h3 class="name" title="'+escapeText(a.name)+'">'+escapeText(a.name)+'</h3></div><div class="meta"><span class="tag">'+escapeText(missingText(a)||a.cat)+'</span><span class="note" title="'+escapeText(a.note)+'">'+escapeText(a.note)+'</span></div><div class="weights">'+weight(item,'model','模型')+weight(item,'clip','CLIP')+'</div></div></article>';
  }).join('')||'<div class="empty">尚未启用 LoRA<br><small>点击「打开 LoRA」前往 LoRA 管理器启用</small></div>';
  onResize();
 }
 function drawLibrary(){
  if(disposed)return;
  const page=libraryPage(data.assets,categories,filter,$('search').value,new Set(chain().filter(item=>item.on).map(item=>item.id)));filter=page.key;
  const active=filter===''?'':filter==='uncategorized'?'uncategorized':'categories';
  $('cats').innerHTML=page.sidebar.map(row=>'<button data-cat="'+escapeText(row.key)+'" class="'+(active===row.key?'active':'')+'" aria-pressed="'+(active===row.key)+'">'+escapeText(row.name)+' <small>'+row.count+'</small></button>').join('');
  const folderPage=page.folderPage;
  navigation.innerHTML=(page.back!==null?'<button type="button" data-nav="'+escapeText(page.back)+'">返回上一级</button>':'')+'<strong>'+escapeText(page.title)+'</strong>'+(folderPage&&page.current&&page.directCount?'<button type="button" data-nav="direct:'+escapeText(page.current.id)+'">直属 LoRA ('+page.directCount+')</button>':'');
  createCategory.title=page.createParent?'在当前模型分类下创建子分类':'创建模型分类';
  $('search').placeholder=page.folders.length||filter==='categories'?'搜索分类或其中的 LoRA':'搜索名称、文件或备注';
  const folderCards=page.folders.map(c=>'<article class="item category-item" data-category="'+escapeText(c.key)+'"><button type="button" class="pick" data-act="open-category">'+photo(null,c.cover||null)+'<span class="caption"><strong class="name" title="'+escapeText(c.name)+'">'+escapeText(c.name)+'</strong><small>'+c.count+' 项 LoRA</small></span></button>'+(c.key.startsWith('category:')?'<button type="button" class="textbtn" data-act="edit-category">编辑分类</button>':'')+'</article>').join('');
  const itemCards=page.items.map(a=>{
   const current=chain().find(i=>i.id===a.id),added=Boolean(current?.on);
   return '<article class="item '+(added?'selected':'')+'" data-id="'+escapeText(a.id)+'"><button class="pick" data-act="add" aria-disabled="'+added+'">'+photo(a.id)+'<span class="caption"><strong class="name" title="'+escapeText(a.name)+'">'+escapeText(a.name)+'</strong><small class="item-category" title="'+escapeText(a.cat)+'">'+escapeText(missingText(a)||a.cat)+'</small><small class="item-path" title="'+escapeText(a.path||a.file||'')+'">'+escapeText(a.path||a.file||'')+'</small></span></button><button class="textbtn" data-act="edit">编辑资料</button><button type="button" class="library-switch" data-act="switch" role="switch" aria-label="启用 '+escapeText(a.name)+'" aria-checked="'+added+'"><span>'+(added?'已启用':'已关闭')+'</span><i aria-hidden="true"></i></button></article>';
  }).join('');
  $('wall').innerHTML=folderCards+itemCards||'<p class="empty">'+(folderPage?'暂无匹配的分类，可点击「创建分类」添加'+(page.directCount?'；已有条目可通过「直属 LoRA」查看':''):'没有匹配的 LoRA')+'</p>';
 }
 async function reload(refresh=false,quiet=false){
  const request=++loadRequest;loading++;if(!quiet)feedback('正在读取资料…');
  try{
   const library=await client.library(refresh);if(disposed||request!==loadRequest)return;
   const before=serializeState(data),snapshot=JSON.stringify([data,categories]);
   categories=library.categories;reconcileLibrary(data,library.items,categories);
   if(serializeState(data)!==before)save();
   if(!quiet||JSON.stringify([data,categories])!==snapshot){render();if($('library').open)drawLibrary()}
   feedback(data.assets.filter(a=>!a.legacy).length+' 项真实 LoRA');
   return true;
  }catch(error){if(!disposed&&request===loadRequest)feedback(error.message);return false}
  finally{loading--}
 }
 function moved(detail={}){
  if(disposed)return;
  applyMoves(data,detail.moves);save();
  if(editingKind==='lora'&&editingAsset){
   const move=detail.moves?.find(m=>m.old_file===editingAsset.file);
   if(move){editing=move.file;editingAsset={...editingAsset,id:move.file,file:move.file,path:move.file};delete editingAsset.folder;
    folderRequest++;$('openFolder').disabled=false;folderPath='';$('folderPath').value='目录已变更，点击打开文件夹读取当前位置';$('copyFolder').disabled=true;$('filename').textContent=move.file;
    if($('editor').open){editStatus.textContent='文件位置已更新，草稿已保留；请读取最新资料后再保存。';reloadDraft.hidden=false}
   }
  }
  if($('organizer').open&&!organizing){previewRequest++;preview=null;$('previewOrganize').disabled=false;$('executeOrganize').disabled=true;$('organizeStatus').textContent='文件位置已变化，请重新预览。'}
  render();if($('library').open)drawLibrary();reload();
 }
 // Moves use the shared window event exactly once; metadata-only changes stay local.
 const onLibraryChanged=event=>{if(!event.detail?.moves?.length)reload()};
 const onMoved=event=>{if(Array.isArray(event.detail?.moves))moved(event.detail)};
 libraryEvents.addEventListener('changed',onLibraryChanged);
 window.addEventListener('chuangjie-lora-moved',onMoved);
 async function syncAutomatically(){
  if(disposed||organizing||busy||loading||drag||$('editor').open||document.hidden)return;
  organizing=true;
  try{
   const result=await autoOrganize(client);
   if(disposed)return;
   if(result.conflict){await reload(true,true);feedback('自动整理遇到冲突：'+result.error);return}
   await reload(true,true);
  }catch(error){if(!disposed){await reload(true,true);feedback('自动整理暂未完成：'+error.message)}}
  finally{organizing=false}
 }

 function attachmentMarkup(row){
  const {companions,preserved}=organizeAttachments(row);
  const texts=Array.isArray(row.text_updates)?row.text_updates:[];
  const list=paths=>'<ul>'+paths.map(path=>'<li>'+escapeText(path)+'</li>').join('')+'</ul>';
  return (texts.length?'<div class="organize-texts"><p>待同步文档（'+texts.length+'）</p>'+list(texts)+'</div>':'')+
   (companions.length?'<details class="organize-companions"><summary>随行附件（'+companions.length+'）</summary>'+list(companions)+'</details>':'')+
   (preserved.length?'<div class="organize-preserved"><p>以下文件归属不明确，保留原位：</p>'+list(preserved)+'</div>':'');
 }
 async function readPreview(){
  if(disposed||organizing)return;
  const request=++previewRequest;preview=null;$('executeOrganize').disabled=true;$('previewOrganize').disabled=true;
  $('organizeStatus').textContent='正在检查本地文件…';$('organizeList').replaceChildren();
  try{
   const result=await client.organizePreview();
   if(disposed||request!==previewRequest||!$('organizer').open)return;
   if(!Array.isArray(result.items))throw Error('未能读取整理预览，请重新预览');
   preview=result;
   const labels={ready:'待整理',blocked:'存在冲突'};
   $('organizeList').innerHTML=result.items.filter(row=>row.status!=='unchanged').map(row=>'<li class="organize-item '+(row.status==='blocked'?'blocked':'')+'"><strong>'+escapeText(labels[row.status]||'无法整理')+'</strong><dl><dt>原位置</dt><dd>'+escapeText(row.source||row.file||'未提供')+'</dd><dt>目标位置</dt><dd>'+escapeText(row.target||'未提供')+'</dd></dl>'+attachmentMarkup(row)+(row.error?'<p class="organize-error">'+escapeText(row.error)+'</p>':'')+'</li>').join('');
   $('executeOrganize').disabled=!canOrganize(preview);
   $('organizeStatus').textContent=!result.items.length?'没有需要整理的文件。':result.items.some(row=>row.status==='blocked')?'请先处理列表中的冲突，再重新预览。':canOrganize(preview)?'请核对原位置与目标位置，确认后执行。':result.items.every(row=>row.status==='unchanged')?'所有文件已在目标位置。':'本次预览无法执行，请重新预览。';
  }catch(error){if(!disposed&&request===previewRequest)$('organizeStatus').textContent=error.message}
  finally{if(!disposed&&request===previewRequest)$('previewOrganize').disabled=false}
 }
 $('previewOrganize').onclick=readPreview;
 $('executeOrganize').onclick=async()=>{
  if(disposed||organizing||!canOrganize(preview))return;
  const token=preview.token;preview=null;organizing=true;previewRequest++;
  $('executeOrganize').disabled=true;$('previewOrganize').disabled=true;$('cancelOrganize').disabled=true;
  $('organizeStatus').textContent='正在整理文件…';
  try{
   const result=await client.organize(token);notifyLibraryChanged(result);
   if(disposed)return;
   $('organizeStatus').textContent='整理完成，已更新 '+(result.moves?.length||0)+' 项文件位置'+(result.text_count?'，已同步 '+result.text_count+' 份文档':'')+'。';
  }catch(error){if(!disposed)$('organizeStatus').textContent=error.message+'；请重新预览后再试。'}
  finally{organizing=false;if(!disposed){$('previewOrganize').disabled=false;$('cancelOrganize').disabled=false}}
 };
 $('cancelOrganize').onclick=()=>{if(!organizing)$('organizer').close()};
 $('organizer').addEventListener('cancel',event=>{if(organizing)event.preventDefault()});
 $('organizer').addEventListener('close',()=>{preview=null;previewRequest++;$('executeOrganize').disabled=true;$('previewOrganize').disabled=false});
 function editorMode(kind){
  editingKind=kind;
  deleteButton.hidden=!editingAsset||(kind==='lora'&&editingAsset.legacy);
  deleteButton.textContent=kind==='category'?'删除分类':'删除 LoRA';
  for(const id of ['category','subcategory','notes','trigger'])$(id).closest('label').hidden=kind==='category';
  $('editTitle').textContent=kind==='category'?(editingAsset?'编辑分类':'创建分类'):'编辑资料';
  $('editForm').querySelector('.primary').textContent=kind==='category'?'保存分类':'保存资料';
  $('displayName').maxLength=kind==='category'?128:256;
  $('folderControls').hidden=kind==='category';
 }
 function categoryOptions(selected){
  const path=categoryPath(selected,categories),parent=path[0];
  $('category').innerHTML='<option value="">未分类 LoRA</option>'+categories.filter(c=>c.scope==='lora'&&(c.parent===null||!categories.some(p=>p.scope==='lora'&&p.id===c.parent))).map(c=>'<option value="'+escapeText(c.id)+'">'+escapeText(c.name)+'</option>').join('');
  if(parent&&!Array.from($('category').options).some(o=>o.value===parent.id))$('category').add(new Option(parent.name,parent.id));
  if(selected&&!parent)$('category').add(new Option('原分类（保留原归属）',selected));
  $('category').value=parent?.id||selected;
  updateSubcategories(selected);
 }
 function edit(id){
  editing=id;editingAsset=structuredClone(asset(id));coverRequest++;coverDraft=editingAsset.cover;
  editorMode('lora');
  categoryChanged=false;
  $('coverPreview').innerHTML=photo(id);$('coverStatus').textContent='';editStatus.textContent='';reloadDraft.hidden=true;
  $('editForm').querySelector('.primary').disabled=false;
  $('filename').textContent=editingAsset.legacy?'第 2 批示例，尚未关联真实 LoRA':editingAsset.path;
  folderRequest++;folderPath=editingAsset.folder||'';$('folderPath').value=folderPath||'点击打开文件夹读取当前位置';
  $('openFolder').disabled=Boolean(editingAsset.legacy||editingAsset.missing);$('copyFolder').disabled=!folderPath;
  $('trigger').value=editingAsset.trigger;$('displayName').value=editingAsset.name;$('notes').value=editingAsset.note;
  $('notes').maxLength=32000;
  categoryOptions(editingAsset.categories?.[0]||(editingAsset.legacy&&editingAsset.cat!=='未分类'?'legacy:'+editingAsset.cat:''));
  $('editor').showModal();
 }
 function updateSubcategories(selected=''){
  const parent=$('category').value;
  const options=categories.filter(c=>c.scope==='lora'&&c.id!==parent&&categoryPath(c.id,categories)[0]?.id===parent);
  $('subcategory').innerHTML='<option value="">不选子分类（直属当前分类）</option>'+options.map(c=>'<option value="'+escapeText(c.id)+'">'+escapeText(categoryPath(c.id,categories).slice(1).map(p=>p.name).join(' / '))+'</option>').join('');
  $('subcategory').disabled=!parent||!options.length;
  $('subcategory').value=options.some(c=>c.id===selected)?selected:'';
 }
 $('category').onchange=()=>{categoryChanged=true;updateSubcategories()};
 $('subcategory').onchange=()=>{categoryChanged=true};
 function editCategory(id=null){
  const category=id?categories.find(c=>c.scope==='lora'&&c.id===id):null;
  if(id&&!category){feedback('分类已不存在，请刷新资料');return}
  editing=id;editingAsset=category?structuredClone(category):null;
  categoryParent=category?category.parent:libraryPage(data.assets,categories,filter).createParent;
  editorMode('category');coverRequest++;coverDraft=category?.cover||null;
  $('coverPreview').innerHTML=photo(null,coverDraft);$('coverStatus').textContent='';editStatus.textContent='';reloadDraft.hidden=true;
  $('displayName').value=category?.name||'';
  $('filename').textContent=categoryParent?'上级分类：'+categoryPath(categoryParent,categories).map(c=>c.name).join(' / '):'模型分类';
  $('editForm').querySelector('.primary').disabled=false;$('editor').showModal();$('displayName').focus();
 }
 createCategory.onclick=()=>editCategory();
 $('openFolder').onclick=async()=>{
  if(disposed||busy||editingKind!=='lora'||!editingAsset?.file)return;
  const request=++folderRequest,file=editingAsset.file;$('openFolder').disabled=true;
  try{
   const result=await client.openFolder(file);
   if(disposed||request!==folderRequest||!$('editor').open)return;
   folderPath=result.path||'';$('folderPath').value=folderPath;$('copyFolder').disabled=!folderPath;
   editStatus.textContent=result.opened?'已在 ComfyUI 服务端打开文件夹。':'未能自动打开服务端文件夹，可复制目录后手动打开。';
  }catch(error){if(!disposed&&request===folderRequest)editStatus.textContent=error.message}
  finally{if(!disposed&&request===folderRequest)$('openFolder').disabled=false}
 };
 $('copyFolder').onclick=async()=>{
  if(!folderPath)return;
  try{await navigator.clipboard.writeText(folderPath);if(!disposed)editStatus.textContent='目录已复制。'}
  catch{if(!disposed){$('folderPath').focus();$('folderPath').select();editStatus.textContent='请复制上方目录。'}}
 };
 $('removeCover').onclick=()=>{if(busy)return;coverRequest++;coverDraft=null;$('coverPreview').innerHTML=photo(null,null);$('coverStatus').textContent='保存后移除封面';$('editForm').querySelector('.primary').disabled=false};
 $('chooseCover').onclick=()=>$('coverFile').click();
 $('coverFile').onchange=async event=>{
  const file=event.target.files[0];event.target.value='';if(!file||busy)return;
  const request=++coverRequest,submit=$('editForm').querySelector('.primary');submit.disabled=true;
  $('coverStatus').textContent='正在读取图片…';let bitmap;
  try{
   if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error();
   bitmap=await createImageBitmap(file);if(disposed||request!==coverRequest||!$('editor').open)return;
   const scale=Math.min(1,512/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
   canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
   canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);coverDraft=canvas.toDataURL('image/webp',.82);
   $('coverPreview').innerHTML=photo(editing,coverDraft);$('coverStatus').textContent='保存资料后应用';
  }catch{if(!disposed&&request===coverRequest)$('coverStatus').textContent='请选择可读取的 PNG、JPEG 或 WebP 图片'}
  finally{bitmap?.close();if(!disposed&&request===coverRequest)submit.disabled=false}
 };
 $('editor').addEventListener('close',()=>{coverRequest++;folderRequest++});
 $('editor').addEventListener('cancel',event=>{if(busy)event.preventDefault()});
 $('cancel').onclick=()=>{if(!busy)$('editor').close()};
 deleteButton.onclick=async()=>{
  if(busy||!editingAsset)return;
  const isCategory=editingKind==='category',item=editingAsset;
  const message=isCategory?'确定删除分类“'+item.name+'”吗？\n仅可删除空分类，分类对应的本地目录和封面也会删除。':'确定删除 LoRA“'+item.name+'”吗？\n本地模型文件会被删除；如果是该模型的专属目录，目录内所有文件和附件也会被删除。此操作无法撤销。';
  if(!window.confirm(message))return;
  busy=true;deleteButton.disabled=true;$('cancel').disabled=true;$('editForm').querySelector('.primary').disabled=true;
  editStatus.textContent='正在删除…';
  try{
   const result=isCategory?await client.deleteCategory(item):await client.deleteLora(item);
   if(disposed)return;
   $('editor').close();await reload(true);notifyLibraryChanged(result);
  }catch(error){if(!disposed)editStatus.textContent=error.message}
  finally{busy=false;if(!disposed){deleteButton.disabled=false;$('cancel').disabled=false;$('editForm').querySelector('.primary').disabled=false}}
 };
 reloadDraft.onclick=async()=>{
  if(disposed||busy)return;
  const original=editingAsset,selected=$('subcategory').value||$('category').value;busy=true;reloadDraft.disabled=true;
  $('cancel').disabled=true;$('editForm').querySelector('.primary').disabled=true;
  try{
   const loaded=await reload(true);
   if(disposed||editingAsset!==original||!$('editor').open)return;
   const latest=editingKind==='category'?categories.find(c=>c.scope==='lora'&&c.id===editing):asset(editing);
   if(!loaded||!latest||latest.missing){editStatus.textContent='未能读取最新资料，草稿已保留，请稍后重试。';return}
   editingAsset=structuredClone(latest);reloadDraft.hidden=true;
   if(editingKind==='lora')categoryOptions(categoryChanged?selected:latest.categories?.[0]||'');
   editStatus.textContent='已读取最新资料，草稿已保留；再次保存将以当前表单覆盖该条资料。';
  }finally{
   busy=false;if(!disposed){reloadDraft.disabled=false;$('cancel').disabled=false;$('editForm').querySelector('.primary').disabled=false}
  }
 };
 $('editForm').onsubmit=async event=>{
  event.preventDefault();if(busy)return;
  const draft={name:$('displayName').value.trim(),categoryId:$('subcategory').value||$('category').value,categoryChanged,note:$('notes').value.trim(),trigger:$('trigger').value.trim(),cover:coverDraft,parent:categoryParent};
  if(!draft.name)return;
  busy=true;$('cancel').disabled=true;$('editForm').querySelector('.primary').disabled=true;editStatus.textContent='正在保存…';
  try{
   if(editingKind==='category'){
    const saved=await client.saveCategory(editingAsset,draft,categories);
    const index=categories.findIndex(c=>c.id===saved.id);if(index<0)categories.push(saved);else categories[index]=saved;
    notifyLibraryChanged(saved);
   }
   else if(editingAsset.legacy){
    const path=categoryPath(draft.categoryId,categories),cat=path.length?path.map(c=>c.name).join(' / '):draft.categoryId.startsWith('legacy:')?editingAsset.cat:'未分类';
    Object.assign(asset(editing),{name:draft.name,note:draft.note,trigger:draft.trigger,cover:draft.cover,cat,modelCat:path[0]?.name||'',subcat:path.slice(1).map(c=>c.name).join(' / '),categories:path.length?[draft.categoryId]:[]});save();
   }
   else{const saved=await client.save(editingAsset,draft,categories);notifyLibraryChanged(saved)}
   if(disposed)return;
   $('editor').close();render();if($('library').open)drawLibrary();
  }catch(error){if(!disposed){editStatus.textContent=error.message;reloadDraft.hidden=![400,409].includes(error.status)}}
  finally{busy=false;if(!disposed){$('cancel').disabled=false;$('editForm').querySelector('.primary').disabled=false;if(!$('editor').open)syncAutomatically()}}
 };
 $('openLib').onclick=()=>{drawLibrary();$('library').showModal();$('search').focus();syncAutomatically()};
 $('done').onclick=()=>$('library').close();$('search').oninput=drawLibrary;
 function navigate(key){filter=key;$('search').value='';drawLibrary();$('wall').scrollTop=0}
 $('cats').onclick=event=>{const button=event.target.closest('[data-cat]');if(button)navigate(button.dataset.cat)};
 navigation.onclick=event=>{const button=event.target.closest('[data-nav]');if(button)navigate(button.dataset.nav)};
 $('wall').onclick=event=>{
  const button=event.target.closest('[data-act]');if(!button)return;
  const id=button.closest('article').dataset.id,action=button.dataset.act;
  if(action==='open-category')return navigate(button.closest('article').dataset.category);
  if(action==='edit-category')return editCategory(button.closest('article').dataset.category.slice(9));
  if(action==='edit')return edit(id);
  const current=chain().find(i=>i.id===id);if(action!=='switch'&&current?.on)return;
  const enabled=action==='switch'?!current?.on:true;
  if(enabled&&asset(id).missing&&!asset(id).legacy){feedback('文件已缺失，请恢复原文件或选择其他 LoRA');return}
  try{setEnabled(data,id,enabled);render();save();drawLibrary()}catch(error){feedback(error.message)}
 };
 function syncWeight(event){
  const el=event.target,key=el.dataset.weight;if(!key)return;
  const item=chain().find(i=>i.id===el.closest('article').dataset.id),value=el.valueAsNumber;
  if(!Number.isFinite(value)||value< -100||value>100){if(event.type==='change')el.value=item[key].toFixed(2);return}
  item[key]=Math.round(value*100)/100;
  for(const field of el.closest('article').querySelectorAll('[data-weight="'+key+'"]'))if(field!==el||event.type==='change')field.value=item[key].toFixed(2);
  save();
 }
 $('stack').oninput=syncWeight;$('stack').onchange=syncWeight;
 function move(from,to){
  if(from===to||to<0||to>=chain().length)return;
  const positions=new Map([...$('stack').children].map(c=>[c.dataset.id,c.getBoundingClientRect().top]));
  moveEntry(data,from,to);render();save();
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)for(const c of $('stack').children){const dy=positions.get(c.dataset.id)-c.getBoundingClientRect().top;if(dy)c.animate([{transform:'translateY('+dy+'px)'},{transform:'none'}],{duration:180,easing:'ease-out'})}
 }
 $('stack').onkeydown=event=>{
  if(!event.target.matches('.grip')||!['ArrowUp','ArrowDown'].includes(event.key))return;
  event.preventDefault();const id=event.target.closest('article').dataset.id,index=chain().findIndex(i=>i.id===id),step=event.key==='ArrowUp'?-1:1;
  let dest=index+step;while(chain()[dest]&&!chain()[dest].on)dest+=step;
  move(index,dest);[...$('stack').children].find(c=>c.dataset.id===id)?.querySelector('.grip').focus();
 };
 $('stack').onpointerdown=event=>{if(!event.target.matches('.grip')||event.button!==0)return;event.target.setPointerCapture(event.pointerId);const card=event.target.closest('article');drag={id:card.dataset.id,target:null};card.classList.add('dragging')};
 function clearMarkers(){for(const card of $('stack').children)card.classList.remove('before','after')}
 $('stack').onpointermove=event=>{if(!drag)return;const card=root.elementFromPoint(event.clientX,event.clientY)?.closest('#stack article');clearMarkers();drag.target=null;if(!card||card.dataset.id===drag.id)return;const rect=card.getBoundingClientRect(),after=event.clientY>rect.top+rect.height/2;drag.target={id:card.dataset.id,after};card.classList.add(after?'after':'before')};
 function finishDrag(event){if(!drag)return;const {id,target}=drag;drag=null;clearMarkers();$('stack').querySelector('.dragging')?.classList.remove('dragging');if(target&&event.type==='pointerup'){const from=chain().findIndex(i=>i.id===id),dest=chain().findIndex(i=>i.id===target.id);move(from,dest+Number(target.after)-Number(from<dest))}}
 $('stack').onpointerup=finishDrag;$('stack').onpointercancel=finishDrag;
 function copyFeedback(text){if(disposed)return;clearTimeout(copyTimer);$('copyStatus').textContent=text;copyTimer=setTimeout(()=>{$('copyStatus').textContent=''},3500)}
 $('copyTriggers').onclick=async()=>{
  if(disposed)return;const text=copyTriggers(data);if(!text){copyFeedback('启用项没有触发词');return}
  try{await navigator.clipboard.writeText(text);copyFeedback('触发词已复制');return}catch{}
  if(disposed)return;
  const field=document.createElement('textarea');field.value=text;document.body.append(field);field.select();
  let copied=false;try{copied=document.execCommand('copy')}catch{}field.remove();
  if(copied)copyFeedback('触发词已复制');else window.prompt('请复制启用项的触发词',text);
 };
 // Watch while the node is alive and idle. Do not replace drafts, drag targets or
 // another request; teardown must release the interval along with the view.
 const syncTimer=setInterval(()=>{
  if(!disposed&&!$('editor').open&&!$('organizer').open&&
     !document.hidden&&!busy&&!drag&&!loading)syncAutomatically();
 },5000);
 render();reload(true).then(()=>syncAutomatically());
 return {
  restore(value){if(disposed)return;data=restoreState(value);render();if($('library').open)drawLibrary();reload(true)},
  dispose(){if(disposed)return;disposed=true;loadRequest++;coverRequest++;folderRequest++;previewRequest++;clearTimeout(copyTimer);clearInterval(syncTimer);libraryEvents.removeEventListener('changed',onLibraryChanged);window.removeEventListener('chuangjie-lora-moved',onMoved);$('editor').close();$('library').close();$('organizer').close();root.replaceChildren()},
 };
}
