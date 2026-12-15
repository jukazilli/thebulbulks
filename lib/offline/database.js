import {activeTraining,scheduleConflict} from '../routine-groups.mjs';
import {occurrenceSlot,sameSlot,projectScheduleChanges,applyScheduleChange,isDateKey,dateKey} from '../agenda.mjs';
import {openDB} from 'idb';
let opening;
const db=()=>opening??=openDB('thebulbulks-offline',1,{upgrade(d){d.createObjectStore('accounts',{keyPath:'id'});d.createObjectStore('meta')}});
const empty=id=>({id,items:[],draft:null,draftStamp:null,outbox:[],grant:null});
export async function readAccount(id){return (await (await db()).get('accounts',id))||empty(id)}
async function change(id,fn){const d=await db(),tx=d.transaction('accounts','readwrite');try{const row=await tx.store.get(id)||empty(id);const result=fn(row);await tx.store.put(row);await tx.done;return result}catch(e){try{tx.abort()}catch{}await tx.done.catch(()=>{});throw e}}
export async function noteVerified(user){const d=await db(),tx=d.transaction(['accounts','meta'],'readwrite'),a=tx.objectStore('accounts'),m=tx.objectStore('meta');const row=await a.get(user.id)||empty(user.id);if(row.grant)row.grant={user:{id:user.id,name:user.name},expiresAt:Date.now()+7*86400000};await a.put(row);await m.put(row.grant?user.id:null,'last');await tx.done;return !!row.grant}
export async function setOfflineGrant(user,enabled){const d=await db(),tx=d.transaction(['accounts','meta'],'readwrite'),a=tx.objectStore('accounts'),m=tx.objectStore('meta');const row=await a.get(user.id)||empty(user.id);row.grant=enabled?{user:{id:user.id,name:user.name},expiresAt:Date.now()+7*86400000}:null;if(!enabled){row.items=[];row.dietDays={};}await a.put(row);await m.put(enabled?user.id:null,'last');await tx.done}
export async function offlineUser(){const d=await db(),id=await d.get('meta','last');if(!id)return null;const r=await readAccount(id);return r.grant?.expiresAt>Date.now()?r.grant.user:null}
export async function lockOffline(){await (await db()).put('meta',null,'last')}
export async function cacheItems(id,items){return change(id,r=>{r.items=items})}
export async function putCachedItem(id,item){return change(id,r=>{r.items=[item,...r.items.filter(x=>x.id!==item.id)]})}
export async function removeCachedItem(id,itemId){return change(id,r=>{r.items=r.items.filter(x=>x.id!==itemId)})}
export async function migrateDraft(id,legacy){return change(id,r=>{if(!r.draft&&legacy?.id&&legacy?.payload?.startedAt&&Array.isArray(legacy.payload.exercises)&&!r.outbox.some(o=>o.item.id===legacy.id)&&!r.items.some(i=>i.id===legacy.id)){r.draft=legacy;r.draftStamp=crypto.randomUUID()}return {draft:r.draft,stamp:r.draftStamp,legacySafe:!!legacy?.id&&(r.draft?.id===legacy.id||r.outbox.some(o=>o.item.id===legacy.id)||r.items.some(i=>i.id===legacy.id))}})}
export async function writeDraft(id,expected,draft,stamp){return change(id,r=>{if(r.draftStamp!==expected)throw Error('Treino aberto em outra janela. Reabra o app.');r.draft=draft;r.draftStamp=stamp;return stamp})}
export async function enqueueWorkout(id,expected,item,seriesOp=null){return change(id,r=>{if(r.draftStamp!==expected||r.draft?.id!==item.id)throw Error('Treino aberto em outra janela. Reabra o app.');if(!r.outbox.some(o=>o.item.id===item.id))r.outbox.push({item,state:'pending',attempts:0,createdAt:Date.now()});if(seriesOp){const ops=r.seriesOutbox??=[];if(!ops.some(o=>o.workoutId===item.id))ops.push(seriesOp)}r.draft=null;r.draftStamp=null;return r.outbox.length})}
export async function ackWorkout(id,item){return change(id,r=>{r.outbox=r.outbox.filter(o=>o.item.id!==item.id);r.items=[item,...r.items.filter(x=>x.id!==item.id)]})}
export async function markFailure(id,itemId,state){return change(id,r=>{const o=r.outbox.find(x=>x.item.id===itemId);if(o){o.state=state;o.attempts++}})}
export async function retryBlocked(id){return change(id,r=>{for(const o of r.outbox)o.state='pending'})}

export async function enqueueStandaloneWorkout(id,item){return change(id,r=>{if(r.draft)throw Error('Finalize o treino em andamento.');if(!r.outbox.some(o=>o.item.id===item.id)&&!r.items.some(i=>i.id===item.id))r.outbox.push({item,state:'pending',attempts:0,createdAt:Date.now()});return r.outbox.length})}

export async function enqueueSchedule(id,occ,patch){return change(id,r=>{
 const ops=r.scheduleOutbox??=[],groups=r.items.filter(i=>i.kind==='group'),history=[...r.items,...r.outbox.map(x=>x.item)].filter(i=>i.kind==='workout'),today=dateKey(Date.now());
 const allRoutines=r.items.filter(i=>i.kind==='routine'),activeBase=activeTraining(allRoutines,groups);
 const projectedActive=projectScheduleChanges(activeBase,ops,{history,today});
 const routine=projectedActive.find(i=>i.id===occ.routineId)||projectScheduleChanges(allRoutines,ops,{history,today}).find(i=>i.id===occ.routineId);
 if(!routine)throw Error('Rotina indisponível. Atualize a agenda.');
 if(ops.some(o=>o.routineId===occ.routineId&&o.originalDate===occ.originalDate&&o.state==='blocked'))throw Error('Revise a sincronização no Perfil.');
 const context=routine.groupSchedule?{routineId:routine.id,groupSchedule:routine.groupSchedule,groupRoutines:projectedActive.filter(x=>x.payload.groupId===routine.payload.groupId),history,today}:null;
 const base=occurrenceSlot(routine.payload,occ.originalDate,context);
 if(!base||base.cancelled||base.date<today)throw Error('Este treino já passou.');
 const key=occ.routineId+':'+occ.originalDate;
 if(r.draft?.payload.occurrenceKey===key||[...r.items,...r.outbox.map(x=>x.item)].some(i=>i.kind==='workout'&&(i.payload.occurrenceKey===key||!i.payload.occurrenceKey&&i.payload.routineId===occ.routineId&&dateKey(i.payload.startedAt)===base.date)))throw Error('Treino já iniciado ou concluído.');
 const desired={...base,...patch,cancelled:false};
 if(!isDateKey(desired.date)||desired.date<today||!/^([01]\d|2[0-3]):[0-5]\d$/.test(desired.time))throw Error('Confira a data e o horário.');
 if(sameSlot(base,desired))return {date:desired.date,time:desired.time,queued:false};
 const operation={id:crypto.randomUUID(),routineId:occ.routineId,originalDate:occ.originalDate,base,desired,state:'pending',createdAt:Date.now()};
 const next=applyScheduleChange(routine.payload,operation,context);if(!activeBase.some(i=>i.id===routine.id))throw Error('Treino arquivado.');const conflict=scheduleConflict(projectedActive,{...routine,payload:next.payload},today);if(conflict)throw Error('Horário ocupado por '+conflict+'.');
 ops.push(operation);return {date:desired.date,time:desired.time,queued:true};
})}
export async function ackSchedule(id,operation,item){return change(id,r=>{
 r.scheduleOutbox=(r.scheduleOutbox||[]).filter(o=>o.id!==operation.id);
 const current=r.items.find(i=>i.id===item.id);
 if(!current||current.revision<=item.revision)r.items=[item,...r.items.filter(i=>i.id!==item.id)];
})}
export async function blockSchedule(id,operation,remote){return change(id,r=>{
 for(const o of r.scheduleOutbox||[])if(o.routineId===operation.routineId&&o.originalDate===operation.originalDate)o.state='blocked';
 if(remote){const current=r.items.find(i=>i.id===remote.id);if(!current||current.revision<=remote.revision)r.items=[remote,...r.items.filter(i=>i.id!==remote.id)]}
})}
export async function discardBlockedSchedule(id){return change(id,r=>{r.scheduleOutbox=(r.scheduleOutbox||[]).filter(o=>o.state!=='blocked')})}

export async function ackSeries(id,op,item){return change(id,r=>{r.seriesOutbox=(r.seriesOutbox||[]).filter(o=>o.id!==op.id);const current=r.items.find(i=>i.id===item.id);if(!current||current.revision<=item.revision)r.items=[item,...r.items.filter(i=>i.id!==item.id)]})}
export async function blockSeries(id,op,remote){return change(id,r=>{for(const o of r.seriesOutbox||[])if(o.routineId===op.routineId)o.state='blocked';if(remote){const current=r.items.find(i=>i.id===remote.id);if(!current||current.revision<=remote.revision)r.items=[remote,...r.items.filter(i=>i.id!==remote.id)]}})}
export async function discardBlockedSeries(id){return change(id,r=>{r.seriesOutbox=(r.seriesOutbox||[]).filter(o=>o.state!=='blocked')})}

const validDietGrant=r=>!!r.grant&&r.grant.expiresAt>Date.now();
export async function readDietOffline(id,day){const r=await readAccount(id);if(!validDietGrant(r))return null;return {snapshot:r.dietDays?.[day]||null,operations:(r.dietOutbox||[]).filter(o=>o.date===day)}}
export async function dietOperations(id){return (await readAccount(id)).dietOutbox||[]}
function saveDietDay(r,day,snapshot){const {day:date,week,current,logs,entries,target,weight}=snapshot;const days=r.dietDays??={};days[day]={day:date,week,current,logs,entries,target,weight};for(const key of Object.keys(days).sort().slice(0,-21))delete days[key]}
export async function cacheDietDay(id,day,snapshot){return change(id,r=>{if(validDietGrant(r))saveDietDay(r,day,snapshot)})}
export async function enqueueDietCompletion(id,day,mealId,completed,operationId){return change(id,r=>{
 if(!validDietGrant(r))throw Error('Acesso offline não autorizado neste aparelho.');
 if(!isDateKey(day)||day>dateKey(Date.now()))throw Error('Data inválida para consumo.');
 const snap=r.dietDays?.[day];if(!snap?.current?.meals?.some(m=>m.id===mealId)||snap.entries?.some(e=>e.meal_id===mealId))throw Error('Refeição indisponível offline.');
 const ops=r.dietOutbox??=[];if(ops.some(o=>o.date===day&&o.mealId===mealId))throw Error('Esta refeição já possui uma alteração pendente.');
 const baseRevision=snap.logs?.find(l=>l.log_date===day&&l.meal_id===mealId)?.sync_revision??null;
 ops.push({operationId,date:day,mealId,completed,baseRevision,state:'pending',createdAt:Date.now()});
 return ops.filter(o=>o.date===day)
})}
export async function ackDietCompletion(id,op,snapshot){return change(id,r=>{r.dietOutbox=(r.dietOutbox||[]).filter(o=>o.operationId!==op.operationId);if(validDietGrant(r)&&snapshot)saveDietDay(r,op.date,snapshot)})}
export async function blockDietCompletion(id,operationId,reason){return change(id,r=>{const op=r.dietOutbox?.find(o=>o.operationId===operationId);if(op){op.state='blocked';op.reason=reason}})}
export async function discardDietConflict(id,operationId){return change(id,r=>{r.dietOutbox=(r.dietOutbox||[]).filter(o=>o.operationId!==operationId||o.state!=='blocked')})}
