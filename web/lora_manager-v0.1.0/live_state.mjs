import {restoreState as restoreDemo} from './state.mjs';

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

export function reconcileLibrary(state,records,categories=[]){
 const names=new Map(categories.filter(c=>c.scope==='lora').map(c=>[c.id,c.name]));
 const incoming=new Map(records.map(record=>[record.file,{
  id:record.file,file:record.file,path:record.file,name:record.name,cat:record.categories.map(id=>names.get(id)||'未知分类').join(' / ')||'未分类',
  note:record.notes,trigger:record.trigger,cover:safeCover(record.cover),categories:[...record.categories],revision:record.revision,
  defaultModel:record.strength_model,defaultClip:record.strength_clip,missing:record.missing===true,
 }]));
 const selected=new Set(state.entries.map(i=>i.id));
 state.assets=[...state.assets.filter(a=>!incoming.has(a.id) && (a.legacy||selected.has(a.id))).map(a=>({...a,missing:true})),...incoming.values()];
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
 return state.entries.filter(i=>i.on).map(i=>assetFor(state,i.id)?.trigger?.trim()).filter(Boolean).join(', ');
}
