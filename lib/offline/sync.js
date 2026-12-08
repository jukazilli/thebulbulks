import {readAccount,ackWorkout,markFailure,ackSchedule,blockSchedule,ackSeries,blockSeries} from './database';import {failureKind} from './model.mjs';
export async function syncWorkouts(id){const row=await readAccount(id);let state='ok';for(const o of row.outbox){if(o.state==='blocked')continue;let response,j;try{response=await fetch('/api/items',{method:'PUT',headers:{'Content-Type':'application/json','X-Bulbulks-Account':id},body:JSON.stringify(o.item),signal:AbortSignal.timeout?AbortSignal.timeout(15000):undefined});j=await response.json()}catch{await markFailure(id,o.item.id,'pending');return 'retry'}if(!response.ok){state=failureKind(response.status);if(state==='blocked'){await markFailure(id,o.item.id,'blocked');continue}await markFailure(id,o.item.id,'pending');return state}if(j.item?.id!==o.item.id||j.item?.kind!=='workout'){await markFailure(id,o.item.id,'pending');return 'retry'}await ackWorkout(id,j.item)}return state}

export async function syncSchedule(id){
 // FIFO per account. New edits are durable; a conflicting occurrence is isolated.
 const row=await readAccount(id),blocked=new Set((row.scheduleOutbox||[]).filter(o=>o.state==='blocked').map(o=>o.routineId+':'+o.originalDate));
 for(const o of row.scheduleOutbox||[]){
 const key=o.routineId+':'+o.originalDate;if(blocked.has(key))continue;
 let r,j;try{r=await fetch('/api/agenda',{method:'PATCH',headers:{'Content-Type':'application/json','X-Bulbulks-Account':id},body:JSON.stringify({routineId:o.routineId,originalDate:o.originalDate,base:o.base,desired:o.desired}),signal:AbortSignal.timeout?AbortSignal.timeout(15000):undefined});j=await r.json()}catch{return 'retry'}
 if(!r.ok){const state=failureKind(r.status);if(state!=='blocked')return state;blocked.add(key);await blockSchedule(id,o,j.item);continue}
 if(j.item?.id!==o.routineId||j.item.kind!=='routine')return 'retry';
 await ackSchedule(id,o,j.item);
 }
 return 'ok';
}

export async function syncSeries(id){const row=await readAccount(id),blocked=new Set((row.seriesOutbox||[]).filter(o=>o.state==='blocked').map(o=>o.routineId));for(const op of row.seriesOutbox||[]){if(blocked.has(op.routineId))continue;if(row.outbox.some(o=>o.item.id===op.workoutId)){if(row.outbox.some(o=>o.item.id===op.workoutId&&o.state==='blocked')){blocked.add(op.routineId);await blockSeries(id,op)}continue}let r,j;try{r=await fetch('/api/routine-series',{method:'PATCH',headers:{'Content-Type':'application/json','X-Bulbulks-Account':id},body:JSON.stringify({routineId:op.routineId,workoutId:op.workoutId,changes:op.changes}),signal:AbortSignal.timeout?AbortSignal.timeout(15000):undefined});j=await r.json()}catch{return 'retry'}if(!r.ok){const state=failureKind(r.status);if(state!=='blocked')return state;blocked.add(op.routineId);await blockSeries(id,op,j.item);continue}if(j.item?.id!==op.routineId||j.item.kind!=='routine')return 'retry';await ackSeries(id,op,j.item)}return 'ok'}
