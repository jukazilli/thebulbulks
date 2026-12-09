export function projectDietCompletion(snapshot,operations){
 if(!snapshot)return null;
 const pending=operations.filter(o=>o.state==='pending'&&o.date===snapshot.day);
 const logs=[...snapshot.logs];
 for(const op of pending){const index=logs.findIndex(l=>l.meal_id===op.mealId&&l.log_date===op.date);const log={meal_id:op.mealId,log_date:op.date,completed:op.completed,sync_revision:op.baseRevision};if(index>=0)logs[index]=log;else logs.push(log)}
 return {...snapshot,logs};
}
export function classifyDietSync(status){return status>=200&&status<300?'accepted':[400,404,409,413,422].includes(status)?'blocked':'retry'}
