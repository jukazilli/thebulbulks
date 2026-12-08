import {types,validMetrics,normalizeName} from './model.mjs';
export function previousValues(history,e,index){
 for(const w of history){const ex=w.payload.exercises.find(x=>(x.id===e.id||normalizeName(x.name)===normalizeName(e.name))&&x.type===e.type&&x.unit===e.unit&&x.sets.some(s=>s.done));if(ex){const s=ex.sets[index];return s?.done?s.values:null}}
 return null
}
export function suggestions(e,s,previous){const result={};for(const k of types[e.type].fields){if(previous?.[k]!==undefined)result[k]=previous[k];else if(s.target[k]!==undefined)result[k]=s.target[k]}return result}
export function confirmedValues(e,s,previous){const hint=suggestions(e,s,previous),values={...s.values};for(const k of types[e.type].fields){if(values[k]!==undefined)continue;const v=hint[k];if(typeof v==='number')values[k]=v;else if(k==='reps'&&typeof v==='string'&&/^\d+$/.test(v))values[k]=Number(v)}return validMetrics(e.type,values)?values:null}
export function restOwner(p){if(!p.restUntil)return null;if(p.restSetId)return p.restSetId;return p.exercises.flatMap(e=>e.sets).filter(s=>s.done).at(-1)?.id||null}
export function reconcileRest(p){const owner=restOwner(p);return p.restUntil&&(!owner||!p.exercises.some(e=>e.sets.some(s=>s.id===owner&&s.done)))?{...p,restUntil:0,restSetId:null}:p}
export function completeSeries(p,exerciseId,setId,done,values,now){const e=p.exercises.find(x=>x.id===exerciseId),s=e?.sets.find(x=>x.id===setId);if(!s)return p;if(done&&!validMetrics(e.type,values))return p;const owner=restOwner(p),rest=setRestSeconds(e,s);return {...p,exercises:p.exercises.map(x=>x.id===exerciseId?{...x,sets:x.sets.map(t=>t.id===setId?{...t,values:done?values:t.values,done}:t)}:x),...(done?{restUntil:rest?now+rest*1000:0,restSetId:rest?setId:null}:owner===setId?{restUntil:0,restSetId:null}:{})}}
const canonicalTarget=t=>Object.fromEntries(['kg','reps','seconds','distance'].filter(k=>t?.[k]!==undefined).map(k=>[k,t[k]]));
export const structure=e=>e.sets.map(s=>({id:s.id,target:canonicalTarget(s.target),...(s.rest===undefined?{}:{rest:s.rest})}));
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const exerciseMetadata=e=>({name:e.name,description:e.description||''});
export function seriesChanges(base,exercises){return base.flatMap(e=>{const next=exercises.find(x=>x.id===e.id&&x.type===e.type&&x.unit===e.unit);if(!next||!next.sets.length)return [];const before=structure(e),after=structure(next),old=exerciseMetadata(e),desired=exerciseMetadata(next),meta=equal(old,desired)?null:{base:old,desired};return equal(before,after)&&!meta?[]:[{exerciseId:e.id,name:e.name,type:e.type,unit:e.unit,base:before,desired:after,...(meta?{metadata:meta}:{})}]})}
export function applySeriesChanges(payload,changes){let changed=false;const exercises=[...payload.exercises];for(const c of changes){const i=exercises.findIndex(e=>e.id===c.exerciseId);if(i<0)return {status:'conflict',payload};const e=exercises[i];if(e.type!==c.type||e.unit!==c.unit)return {status:'conflict',payload};let next=e;
 if(c.metadata){const current=exerciseMetadata(e);if(!equal(current,c.metadata.desired)){if(!equal(current,c.metadata.base))return {status:'conflict',payload};next={...next,...c.metadata.desired}}}else if(e.name!==c.name)return {status:'conflict',payload};
 const current=structure(e),before=structure({sets:c.base}),desired=structure({sets:c.desired});
 if(!equal(before,desired)&&!equal(current,desired)){if(!equal(current,before)||!desired.length||desired.length>40)return {status:'conflict',payload};next={...next,sets:c.desired.map(s=>({...s,values:{},done:false}))}}
 if(next!==e){exercises[i]=next;changed=true}
 }return changed?{status:'changed',payload:{...payload,exercises}}:{status:'unchanged',payload}}
export function projectSeriesChanges(items,operations){return items.map(item=>{if(item.kind!=='routine')return item;let payload=item.payload;for(const op of operations||[]){if(op.routineId!==item.id||op.state==='blocked')continue;const result=applySeriesChanges(payload,op.changes);if(result.status==='changed')payload=result.payload}return payload===item.payload?item:{...item,payload}})}

export function formatRest(seconds){const n=Math.max(0,Math.min(1800,Math.floor(Number(seconds)||0)));return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')}
export function parseRest(value){const raw=String(value).trim();let a;if(/^\d{1,4}$/.test(raw))a=raw.padStart(4,'0').match(/../g).map(Number);else if(/^\d{1,2}:\d{2}$/.test(raw))a=raw.split(':').map(Number);else return null;const n=a[0]*60+a[1];return a[1]<60&&n<=1800?n:null}
export function setRestSeconds(e,s){return s.rest??e.rest}
export function changeSetRest(p,exerciseId,setId,seconds,now){if(!Number.isInteger(seconds)||seconds<0||seconds>1800)return p;const e=p.exercises.find(x=>x.id===exerciseId),s=e?.sets.find(x=>x.id===setId);if(!s)return p;const old=setRestSeconds(e,s);if(old===seconds)return p;const next={...p,exercises:p.exercises.map(x=>x.id===exerciseId?{...x,sets:x.sets.map(t=>t.id===setId?{...t,rest:seconds}:t)}:x)};if(restOwner(p)===setId&&p.restUntil>now){const until=p.restUntil+(seconds-old)*1000;next.restUntil=until>now?until:0;next.restSetId=until>now?setId:null}return next}
