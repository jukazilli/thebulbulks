import {dietOperations,ackDietCompletion,blockDietCompletion} from './offline/database';
import {classifyDietSync} from './diet-offline.mjs';
const inFlight=new Map();
export function syncDietConfirmations(userId,zone,signal){
 if(inFlight.has(userId))return inFlight.get(userId);
 const run=async()=>{
  for(const op of await dietOperations(userId)){
   if(signal?.aborted||op.state!=='pending')continue;
   let r;try{r=await fetch('/api/diet?'+new URLSearchParams({day:op.date,zone}),{method:'POST',cache:'no-store',signal,headers:{'Content-Type':'application/json','X-Bulbulks-Account':userId},body:JSON.stringify({action:'complete',mealId:op.mealId,date:op.date,completed:op.completed,operationId:op.operationId,baseRevision:op.baseRevision})})}catch{break}
   const result=classifyDietSync(r.status);
   if(result==='accepted'){const snapshot=await r.json();await ackDietCompletion(userId,op,snapshot)}
   else if(result==='blocked'){const body=await r.json().catch(()=>({}));await blockDietCompletion(userId,op.operationId,body.error||'O registro mudou. Confira o diário.')}
   else break;
  }
  return await dietOperations(userId);
 };
 const promise=run().finally(()=>inFlight.delete(userId));inFlight.set(userId,promise);return promise;
}
