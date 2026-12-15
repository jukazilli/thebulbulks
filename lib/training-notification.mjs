import {civilDate,civilTimeToEpoch} from './weight-recurrence.mjs';
import {isCyclicSchedule,resolveCycleDay} from './cycle-schedule.mjs';
const DAY=86400000;
const shift=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*DAY).toISOString().slice(0,10);
export function trainingOccurrences(routines,timezone,from,to,workouts=[],now=to){
 const start=civilDate(from,timezone),end=civilDate(to,timezone),today=civilDate(now,timezone),out=[];
 const weekly=[],cyclicGroups=new Map();
 for(const r of routines){
  if(isCyclicSchedule(r.group_schedule)&&r.group_id){
   let g=cyclicGroups.get(r.group_id);
   if(!g){g={schedule:r.group_schedule,items:[]};cyclicGroups.set(r.group_id,g)}
   g.items.push(r);
  }else weekly.push(r);
 }
 const getWorkoutDay=w=>{
  const s=w?.payload?.startedAt??w?.started_at;
  if(s==null)return null;
  const ms=typeof s==='number'?s:Date.parse(s);
  return Number.isFinite(ms)?civilDate(ms,timezone):null;
 };
 for(let day=start;day<=end;day=shift(day,1)){
  const weekday=new Date(day+'T00:00:00Z').getUTCDay();
  for(const r of weekly){
   const exceptions=r.exceptions||[],base=exceptions.find(x=>x.originalDate===day);
   const slots=[...(r.days.includes(weekday)&&!base?[{originalDate:day,time:r.time}]:[]),...exceptions.filter(x=>x.date===day&&!x.cancelled)];
   for(const slot of slots){if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.time))continue;const due=civilTimeToEpoch(day,slot.time,timezone);if(due!==null&&due>=from&&due<=to)out.push({key:r.id+':'+slot.originalDate,routineId:r.id,day,due})}
  }
  for(const {schedule,items} of cyclicGroups.values()){
   const groupRoutines=items.map(r=>({id:r.id,payload:{scheduleExceptions:r.exceptions||[]}}));
   const slot=resolveCycleDay({schedule,groupRoutines,history:workouts,day,today,getWorkoutDay});
   if(slot){
    const matched=items.find(x=>x.id===slot.routine.id);
    const base=(matched?.exceptions||[]).find(x=>x.originalDate===day);
    if(matched&&!base&&/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.time)){
     const due=civilTimeToEpoch(day,slot.time,timezone);
     if(due!==null&&due>=from&&due<=to)out.push({key:matched.id+':'+day,routineId:matched.id,day,due});
    }
   }
   for(const r of items){
    for(const ex of r.exceptions||[]){
     if(ex.date===day&&!ex.cancelled&&/^([01]\d|2[0-3]):[0-5]\d$/.test(ex.time)){
      const due=civilTimeToEpoch(day,ex.time,timezone);
      if(due!==null&&due>=from&&due<=to)out.push({key:r.id+':'+ex.originalDate,routineId:r.id,day,due});
     }
    }
   }
  }
 }
 return out.sort((a,b)=>a.due-b.due||a.key.localeCompare(b.key));
}
export function trainingCompleted(occurrence,workouts,timezone){return workouts.some(w=>w.occurrence_key===occurrence.key||!w.occurrence_key&&w.routine_id===occurrence.routineId&&w.started_at&&civilDate(Date.parse(w.started_at),timezone)===occurrence.day)}
