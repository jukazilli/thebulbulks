import {timeline,dateKey} from './agenda.mjs';
import {civilDate,validTime} from './diet-model.mjs';
// A linked meal follows a specific training ID or a routine group (e.g. cyclic ABCD), not a guessed workout.
export function resolveMealSchedule(meal,day,routines=[],history=[],draft=null,now=Date.now()){
 if(meal.schedule_type==='fixed')return {time:meal.meal_time,label:meal.meal_time?(meal.meal_time.endsWith(':00')?meal.meal_time.slice(0,5):meal.meal_time):'Sem horário',state:'fixed'};
 if(!['before_workout','after_workout'].includes(meal.schedule_type))return {time:null,label:meal.schedule_note||'Sem horário',state:'flexible'};
 const before=meal.schedule_type==='before_workout',base=before?'Antes do treino':'Após o treino';
 const byGroup=!!meal.routine_group_id;
 const groupIds=byGroup?new Set(routines.filter(r=>r.payload?.groupId===meal.routine_group_id).map(r=>r.id)):null;
 const rows=timeline(routines,history,draft,day,now).filter(o=>o.status!=='cancelled'&&(byGroup?(o.item?.payload?.groupId===meal.routine_group_id||(o.workout?.payload?.routineId&&groupIds.has(o.workout.payload.routineId))):(o.item?.id===meal.training_id||o.workout?.payload?.routineId===meal.training_id)));
 if(rows.length!==1)return {time:null,label:rows.length?'Mais de um treino vinculado':base+' · sem treino neste dia',state:'unresolved'};
 const o=rows[0],p=o.workout?.payload,active=o.status==='active'&&draft&&(byGroup?(draft.payload.routineId&&groupIds.has(draft.payload.routineId)):draft.payload.routineId===meal.training_id)?draft.payload:null;
 const anchor=before?(p?.startedAt??active?.startedAt??o.start):(p?.endedAt||active?.endedAt||(!active?o.end:null));
 if(!Number.isFinite(anchor)||!anchor)return {time:null,label:base+' · horário a confirmar',state:'unresolved'};
 const at=anchor+(before?-1:1)*(meal.offset_seconds??0)*1000;
 if(dateKey(at)!==day)return {time:null,label:base+' · em outro dia',state:'unresolved'};
 const d=new Date(at),time=[d.getHours(),d.getMinutes(),d.getSeconds()].map(n=>String(n).padStart(2,'0')).join(':');
 return {time,label:(time.endsWith(':00')?time.slice(0,5):time)+' · '+base,state:p||active?'actual':'estimated',trainingName:o.item?.payload.name||p?.name||''};
}
export function sortDietMeals(meals,day,routines,history,draft,now){
 const inPlanOrder = meals.map(meal => ({
  ...meal,
  resolved: resolveMealSchedule(meal, day, routines, history, draft, now)
 })).sort((a, b) => a.position - b.position);
 let previousTime = null;
 const ranked = inPlanOrder.map(meal => {
  if (meal.resolved.time) previousTime = meal.resolved.time;
  return {meal, time: previousTime ?? ''};
 });
 return ranked.sort((a, b) => a.time.localeCompare(b.time) || a.meal.position - b.meal.position).map(({meal}) => meal);
}
export function weightContext(entries,day,zone){
 const sorted=entries.filter(e=>Number.isFinite(Date.parse(e.measured_at))&&civilDate(new Date(e.measured_at),zone)<=day).sort((a,b)=>Date.parse(b.measured_at)-Date.parse(a.measured_at));
 const latest=sorted[0];if(!latest)return null;
 return {grams:latest.weight_grams,date:civilDate(new Date(latest.measured_at),zone)};
}
