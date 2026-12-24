import {restoreState as restoreDemo,copyTriggerTerms} from './state.mjs';

export const createState = () => ({version:2, assets:[], entries:[]});
export const assetFor = (state,id) => state.assets.find(asset=>asset.id===id);
const string = (value,fallback='') => typeof value==='string'?value:fallback;
const weight = value => Number.isFinite(value)?Math.max(-100,Math.min(100,value)):1;
const safeCover = value => typeof value==='string' && (/^[a-f0-9]{64}\.png$/.test(value) || (value.length<=2_000_000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)))?value:null;

export function restoreState(raw){
 let saved;
 try{saved=typeof raw==='string'?JSON.parse(raw):structuredClone(raw)}catch{return createState()}
 if(saved?.version===1 && Array.isArray(saved.assets) && Array.isArray(saved.entries)){
  const demo=restoreDemo(saved);
  return {version:2,assets:demo.assets.map((asset,id)=>({...asset,id:`legacy:${id}`,file:null,legacy:true,missing:true,cover:safeCover(asset.cover),categories:[],revision:0})),entries:demo.entries.map(item=>({...item,id:`legacy:${item.id}`}))};
 }
 if(saved?.version!==2 || !Array.isArray(saved.assets) || !Array.isArray(saved.entries))return createState();
 const seen=new Set();
 const assets=saved.assets.filter(a=>a && typeof a.id==='string' && !seen.has(a.id) && seen.add(a.id)).map(a=>({
  ...a,name:string(a.name,a.id),cat:string(a.cat,'未分类'),note:string(a.note),trigger:string(a.trigger),cover:safeCover(a.cover),
  categories:Array.isArray(a.categories)?a.categories.filter(x=>typeof x==='string'):[],revision:Number.isInteger(a.revision)?a.revision:0,
 }));
 seen.clear();
 const entries=saved.entries.filter(i=>i && typeof i.id==='string' && !seen.has(i.id) && seen.add(i.id)).map(i=>({id:i.id,on:i.on===true,model:weight(i.model),clip:weight(i.clip)}));
 for(const entry of entries)if(!assets.some(a=>a.id===entry.id))assets.push({id:entry.id,file:entry.id,path:entry.id,name:entry.id,cat:'未分类',note:'',trigger:'',cover:null,categories:[],revision:0,missing:true});
 return {version:2,assets,entries};
}

export function serializeState(state){
 const selected=new Set(state.entries.map(i=>i.id));
 return JSON.stringify({version:2,assets:state.assets.filter(a=>a.legacy||selected.has(a.id)),entries:state.entries});
}

// Apply a batch against the original identities, never against a prior row's target.
// This is live state only: no aliases are persisted for old saved workflows.
export function applyMoves(state,moves=[]){
 const targets=new Map((Array.isArray(moves)?moves:[]).filter(m=>
  typeof m?.old_file==='string'&&typeof m.file==='string'&&m.file&&m.old_file!==m.file).map(m=>[m.old_file,m.file]));
 for(const asset of state.assets){
  const file=!asset.legacy&&targets.get(asset.file||asset.id);
  if(file){Object.assign(asset,{id:file,file,path:file});delete asset.folder}
 }
 for(const entry of state.entries)entry.id=targets.get(entry.id)||entry.id;
 state.assets=[...new Map(state.assets.map(asset=>[asset.id,asset])).values()];
 return state;
}

export function categoryPath(id,categories=[]){
 const lookup=new Map(categories.filter(c=>c.scope==='lora').map(c=>[c.id,c]));
 const path=[],seen=new Set();
 while(lookup.has(id)&&!seen.has(id)){seen.add(id);const item=lookup.get(id);path.unshift(item);id=item.parent}
 return path;
}

export function matchesCategory(asset,key,categories=[]){
 if(!key)return true;
 if(key==='uncategorized')return !(asset.categories?.length)&&(!asset.cat||asset.cat==='未分类');
 if(key.startsWith('legacy:'))return !(asset.categories?.length)&&asset.cat===key.slice(7);
 return (asset.categories||[]).some(id=>categoryPath(id,categories).some(c=>'category:'+c.id===key));
}

export function categoryRows(assets,categories=[]){
 const rows=[{key:'',name:'全部分类',depth:0,count:assets.length}];
 const add=(key,name,depth)=>rows.push({key,name,depth,count:assets.filter(a=>matchesCategory(a,key,categories)).length});
 add('uncategorized','未分类',0);
 const seen=new Set();
 function visit(parent,depth){
  for(const c of categories.filter(c=>c.scope==='lora'&&c.parent===parent&&!seen.has(c.id))){
   seen.add(c.id);add('category:'+c.id,c.name,depth);visit(c.id,depth+1);
  }
 }
 visit(null,0);
 // Keep orphaned shared records reachable without following malformed cycles.
 for(const c of categories.filter(c=>c.scope==='lora'&&!seen.has(c.id))){seen.add(c.id);add('category:'+c.id,c.name,0)}
 for(const name of new Set(assets.filter(a=>!a.categories?.length&&a.cat&&a.cat!=='未分类').map(a=>a.cat)))add('legacy:'+name,name,0);
 return rows;
}

export function libraryPage(assets,categories=[],key='',query='',enabled=null){
 const shared=categories.filter(c=>c.scope==='lora'),lookup=new Map(shared.map(c=>[c.id,c]));
 const rows=categoryRows(assets,categories),q=query.trim().toLowerCase();
 const contains=a=>[a.name,a.note,a.path,a.cat,a.trigger].join(' ').toLowerCase().includes(q);
 const isDirect=(a,id)=>(a.categories||[]).includes(id);
 let current=key.startsWith('category:')?lookup.get(key.slice(9)):key.startsWith('direct:')?lookup.get(key.slice(7)):null;
 if((key.startsWith('category:')||key.startsWith('direct:'))&&!current)key='categories';
 const path=current?categoryPath(current.id,categories):[];
 const activeAssets=enabled instanceof Set?assets.filter(a=>enabled.has(a.id)):assets;
 const sidebar=[{key:'',name:'已启用 LoRA',count:activeAssets.length},
  {key:'uncategorized',name:'未分类 LoRA',count:assets.filter(a=>matchesCategory(a,'uncategorized',categories)).length},
  {key:'categories',name:'全部分类',count:rows.filter(r=>r.depth===0&&r.key&&!['uncategorized'].includes(r.key)).length}];
 const folder=c=>({...c,key:'category:'+c.id,count:assets.filter(a=>matchesCategory(a,'category:'+c.id,categories)).length});
 let folders=[],items=[],directCount=0;
 if(key==='categories'){
  folders=shared.filter(c=>c.parent===null||!lookup.has(c.parent)).map(folder);
  // Preserve navigability of malformed legacy parent cycles without recursing.
  for(const c of shared)if(!categoryPath(c.id,categories).some(p=>folders.some(f=>f.id===p.id)))folders.push(folder(c));
  folders.push(...rows.filter(r=>r.key.startsWith('legacy:')).map(r=>({...r,id:r.key,cover:null})));
 }else if(current&&!key.startsWith('direct:')){
  folders=shared.filter(c=>c.parent===current.id&&c.id!==current.id).map(folder);
  directCount=assets.filter(a=>isDirect(a,current.id)).length;
  if(!folders.length&&current.parent!==null)items=assets.filter(a=>matchesCategory(a,'category:'+current.id,categories));
 }else items=(key===''?activeAssets:assets).filter(a=>current?isDirect(a,current.id):matchesCategory(a,key,categories));
 const folderPage=Boolean(key==='categories'||current&&!key.startsWith('direct:')&&(current.parent===null||folders.length));
 folders=folders.filter(c=>!q||c.name.toLowerCase().includes(q)||assets.some(a=>matchesCategory(a,c.key,categories)&&contains(a)));
 items=items.filter(contains);
 const title=current?path.map(c=>c.name).join(' / ')+(key.startsWith('direct:')?' / 直属 LoRA':''):sidebar.find(r=>r.key===key)?.name||key.slice(7);
 return {key,sidebar,folders,items,current,path,title,directCount,folderPage,
  createParent:current?(path.length>1?path[0].id:current.id):null,
  back:current?(key.startsWith('direct:')?'category:'+current.id:lookup.has(current.parent)?'category:'+current.parent:'categories'):key.startsWith('legacy:')?'categories':null};
}

export function reconcileLibrary(state,records,categories=[]){
 const paths=record=>record.categories.map(id=>categoryPath(id,categories));
 const incoming=new Map(records.filter(record=>record.missing!==true).map(record=>[record.file,{
  id:record.file,file:record.file,path:record.file,folder:string(record.folder),name:record.name,cat:paths(record).map(path=>path.map(c=>c.name).join(' / ')||'未知分类').join(' · ')||'未分类',
  modelCat:paths(record)[0]?.[0]?.name||'',subcat:paths(record)[0]?.slice(1).map(c=>c.name).join(' / ')||'',
  note:record.notes,trigger:record.trigger,cover:safeCover(record.cover),categories:[...record.categories],revision:record.revision,
  defaultModel:record.strength_model,defaultClip:record.strength_clip,missing:record.missing===true,
 }]));
 // Reconcile only after a complete successful library read. Keep old demo
 // migration data, but do not resurrect deleted files from workflow snapshots.
 const legacy=new Set(state.assets.filter(a=>a.legacy).map(a=>a.id));
 state.entries=state.entries.filter(entry=>incoming.has(entry.id)||legacy.has(entry.id));
 state.assets=[...state.assets.filter(a=>a.legacy&&!incoming.has(a.id)),...incoming.values()];
 return state;
}

export function setEnabled(state,id,on){
 const asset=assetFor(state,id);if(!asset)return;
 const entry=state.entries.find(item=>item.id===id);
 if(entry){entry.on=on;return}
 if(state.entries.length>=512)throw Error('每个节点最多选择 512 项 LoRA');
 state.entries.push({id,on,model:weight(asset.defaultModel),clip:weight(asset.defaultClip)});
}

export function moveEntry(state,from,to){
 if(from===to||from<0||from>=state.entries.length||to<0||to>=state.entries.length)return false;
 state.entries.splice(to,0,state.entries.splice(from,1)[0]);return true;
}

export function copyTriggers(state){
 return copyTriggerTerms(state.entries.filter(i=>i.on).map(i=>assetFor(state,i.id)?.trigger));
}
