import {seeds} from './seeds.mjs';
import {restoreState,serializeState,copyTriggers,moveEntry,setEnabled,assetFor,reconcileLibrary,categoryRows,matchesCategory} from './live_state.mjs';
import {client,PREFIX,libraryEvents,notifyLibraryChanged} from './library.mjs';
import {markup} from './template.mjs';

export function mountView(root,initial,onChange,onResize){
 root.innerHTML=markup;
 const $=id=>root.getElementById(id);
 const escapeText=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let data=restoreState(initial),disposed=false,filter='',editing=null,editingAsset=null,drag=null;
 let coverDraft,coverRequest=0,loadRequest=0,categories=[],copyTimer,busy=false;
 const asset=id=>assetFor(data,id);
 const chain=()=>data.entries;
 function save(){if(!disposed)onChange(serializeState(data))}
 const note=root.querySelector('.batch-note');
 note.textContent='资料与创界集成控制台共享；启停、顺序和强度由当前节点保存。';
 const refresh=document.createElement('button');refresh.id='refreshLib';refresh.textContent='刷新资料';
 $('done').before(refresh);
 const libraryStatus=document.createElement('small');libraryStatus.id='libraryStatus';libraryStatus.setAttribute('role','status');
 $('library').querySelector('.dialoghead').after(libraryStatus);
 const editStatus=document.createElement('small');editStatus.id='editStatus';editStatus.setAttribute('role','status');
 $('filename').after(editStatus);
 const reloadDraft=document.createElement('button');reloadDraft.id='reloadDraft';reloadDraft.type='button';
 reloadDraft.textContent='读取最新资料，保留草稿';reloadDraft.hidden=true;editStatus.after(reloadDraft);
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
  }).join('')||'<div class="empty">尚未启用 LoRA<br><small>点击「打开 LoRA」前往 LoRA 仓库启用</small></div>';
  onResize();
 }
 function drawLibrary(){
  if(disposed)return;
  const rows=categoryRows(data.assets,categories);if(!rows.some(row=>row.key===filter))filter='';
  $('cats').innerHTML=rows.map(row=>'<button data-cat="'+escapeText(row.key)+'" class="'+(filter===row.key?'active':'')+'" aria-pressed="'+(filter===row.key)+'" style="padding-inline-start:'+Math.min(70,11+row.depth*18)+'px" title="'+escapeText(row.name)+'">'+(row.depth?'↳ ':'')+escapeText(row.name)+' <small>'+row.count+'</small></button>').join('');
  const q=$('search').value.trim().toLowerCase();
  $('wall').innerHTML=data.assets.map(a=>{
   if(!matchesCategory(a,filter,categories)||![a.name,a.note,a.path,a.cat,a.trigger].join(' ').toLowerCase().includes(q))return '';
   const current=chain().find(i=>i.id===a.id),added=Boolean(current?.on);
   return '<article class="item '+(added?'selected':'')+'" data-id="'+escapeText(a.id)+'"><button class="pick" data-act="add" aria-disabled="'+added+'">'+photo(a.id)+'<span class="caption"><strong class="name">'+escapeText(a.name)+'</strong><small>'+escapeText(missingText(a)||a.cat)+'　'+(added?'✓ 已启用':'＋ 启用')+'</small></span></button><button class="textbtn" data-act="edit">编辑资料</button><button type="button" class="library-switch" data-act="switch" role="switch" aria-label="启用 '+escapeText(a.name)+'" aria-checked="'+added+'"><span>'+(added?'已启用':'已关闭')+'</span><i aria-hidden="true"></i></button></article>';
  }).join('')||'<p class="empty">没有匹配的 LoRA</p>';
 }
 async function reload(refresh=false){
  const request=++loadRequest;feedback('正在读取资料…');
  try{
   const library=await client.library(refresh);if(disposed||request!==loadRequest)return;
   const before=serializeState(data);categories=library.categories;reconcileLibrary(data,library.items,categories);
   if(serializeState(data)!==before)save();render();if($('library').open)drawLibrary();
   feedback(library.items.length+' 项真实 LoRA');
   return true;
  }catch(error){if(!disposed&&request===loadRequest)feedback(error.message);return false}
 }
 const onLibraryChanged=()=>reload();libraryEvents.addEventListener('changed',onLibraryChanged);
 refresh.onclick=()=>reload(true);
 function edit(id){
  editing=id;editingAsset=structuredClone(asset(id));coverRequest++;coverDraft=editingAsset.cover;
  $('coverPreview').innerHTML=photo(id);$('coverStatus').textContent='';editStatus.textContent='';reloadDraft.hidden=true;
  $('editForm').querySelector('.primary').disabled=false;
  $('filename').textContent=editingAsset.legacy?'第 2 批示例，尚未关联真实 LoRA':editingAsset.path;
  $('trigger').value=editingAsset.trigger;$('displayName').value=editingAsset.name;$('notes').value=editingAsset.note;$('category').value=editingAsset.modelCat??(editingAsset.cat==='未分类'?'':editingAsset.cat);
  $('subcategory').value=editingAsset.subcat||'';
  $('displayName').maxLength=256;$('notes').maxLength=32000;$('category').maxLength=128;
  $('options').innerHTML=[...new Set(categories.filter(c=>c.scope==='lora'&&c.parent===null).map(c=>c.name))].map(cat=>'<option value="'+escapeText(cat)+'">').join('');
  updateSubcategories();
  $('editor').showModal();
 }
 function updateSubcategories(){
  const parent=categories.find(c=>c.scope==='lora'&&c.parent===null&&c.name===$('category').value.trim());
  $('suboptions').innerHTML=categories.filter(c=>c.scope==='lora'&&parent&&c.parent===parent.id).map(c=>'<option value="'+escapeText(c.name)+'">').join('');
 }
 $('category').oninput=updateSubcategories;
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
 $('editor').addEventListener('close',()=>{coverRequest++});
 $('editor').addEventListener('cancel',event=>{if(busy)event.preventDefault()});
 $('cancel').onclick=()=>{if(!busy)$('editor').close()};
 reloadDraft.onclick=async()=>{
  if(disposed||busy)return;
  const original=editingAsset;busy=true;reloadDraft.disabled=true;
  $('cancel').disabled=true;$('editForm').querySelector('.primary').disabled=true;
  try{
   const loaded=await reload(true);
   if(disposed||editingAsset!==original||!$('editor').open)return;
   const latest=asset(editing);
   if(!loaded||!latest||latest.missing){editStatus.textContent='未能读取最新资料，草稿已保留，请稍后重试。';return}
   editingAsset=structuredClone(latest);reloadDraft.hidden=true;
   editStatus.textContent='已读取最新资料，草稿已保留；再次保存将以当前表单覆盖该条资料。';
  }finally{
   busy=false;if(!disposed){reloadDraft.disabled=false;$('cancel').disabled=false;$('editForm').querySelector('.primary').disabled=false}
  }
 };
 $('editForm').onsubmit=async event=>{
  event.preventDefault();if(busy)return;
  const draft={name:$('displayName').value.trim(),cat:$('category').value.trim(),subcat:$('subcategory').value.trim(),note:$('notes').value.trim(),trigger:$('trigger').value.trim(),cover:coverDraft};
  if(!draft.name)return;
  if(draft.subcat&&!draft.cat){editStatus.textContent='请先填写分类，再填写子分类';return}
  busy=true;$('cancel').disabled=true;$('editForm').querySelector('.primary').disabled=true;editStatus.textContent='正在保存…';
  try{
   if(editingAsset.legacy){Object.assign(asset(editing),draft,{modelCat:draft.cat,cat:[draft.cat,draft.subcat].filter(Boolean).join(' / ')||'未分类'});save()}
   else{await client.save(editingAsset,draft,categories);notifyLibraryChanged()}
   if(disposed)return;
   $('editor').close();render();if($('library').open)drawLibrary();
  }catch(error){if(!disposed){editStatus.textContent=error.message;reloadDraft.hidden=error.status!==409}}
  finally{busy=false;if(!disposed){$('cancel').disabled=false;$('editForm').querySelector('.primary').disabled=false}}
 };
 $('openLib').onclick=()=>{drawLibrary();$('library').showModal();$('search').focus();reload()};
 $('done').onclick=()=>$('library').close();$('search').oninput=drawLibrary;
 $('cats').onclick=event=>{const button=event.target.closest('[data-cat]');if(button){filter=button.dataset.cat;drawLibrary();$('wall').scrollTop=0}};
 $('wall').onclick=event=>{
  const button=event.target.closest('[data-act]');if(!button)return;
  const id=button.closest('article').dataset.id,action=button.dataset.act;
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
 render();reload();
 return {
  restore(value){if(disposed)return;data=restoreState(value);render();if($('library').open)drawLibrary();reload()},
  dispose(){if(disposed)return;disposed=true;loadRequest++;coverRequest++;clearTimeout(copyTimer);libraryEvents.removeEventListener('changed',onLibraryChanged);$('editor').close();$('library').close();root.replaceChildren()},
 };
}
