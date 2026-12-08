import {civilDate,civilTimeToEpoch} from './weight-recurrence.mjs';
const DAY=86400000;
const shift=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*DAY).toISOString().slice(0,10);
export function trainingOccurrences(routines,timezone,from,to){
 const start=civilDate(from,timezone),end=civilDate(to,timezone),out=[];
 for(let day=start;day<=end;day=shift(day,1)){
  const weekday=new Date(day+'T00:00:00Z').getUTCDay();
  for(const r of routines){
   const exceptions=r.exceptions||[],base=exceptions.find(x=>x.originalDate===day);
   const slots=[...(r.days.includes(weekday)&&!base?[{originalDate:day,time:r.time}]:[]),...exceptions.filter(x=>x.date===day&&!x.cancelled)];
   for(const slot of slots){if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.time))continue;const due=civilTimeToEpoch(day,slot.time,timezone);if(due!==null&&due>=from&&due<=to)out.push({key:r.id+':'+slot.originalDate,routineId:r.id,day,due})}
  }
 }
 return out.sort((a,b)=>a.due-b.due||a.key.localeCompare(b.key));
}
export function trainingCompleted(occurrence,workouts,timezone){return workouts.some(w=>w.occurrence_key===occurrence.key||!w.occurrence_key&&w.routine_id===occurrence.routineId&&w.started_at&&civilDate(Date.parse(w.started_at),timezone)===occurrence.day)}
