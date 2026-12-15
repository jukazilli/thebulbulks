import {isCyclicSchedule,resolveCycleDay} from './cycle-schedule.mjs';

// Calendário civil do dispositivo: não use UTC para determinar o dia de treino.
export function dateKey(value){const d=new Date(value);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
export function dateFromKey(key){const [y,m,d]=key.split('-').map(Number);return new Date(y,m-1,d,12)}
export function isDateKey(key){return typeof key==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(key)&&dateKey(dateFromKey(key))===key}
export function addDays(key,days){const d=dateFromKey(key);d.setDate(d.getDate()+days);return dateKey(d)}
export function weekStart(key){return addDays(key,-((dateFromKey(key).getDay()+6)%7))}
export function atTime(key,time){const d=dateFromKey(key),[h,m]=time.split(':').map(Number);d.setHours(h,m,0,0);return +d}
export function occurrenceKey(id,date){return id+':'+date}
export async function occurrenceId(key){const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('bulbulks:occurrence:'+key)));hash[6]=(hash[6]&15)|80;hash[8]=(hash[8]&63)|128;const h=Array.from(hash.slice(0,16),n=>n.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20)}

export function projectDay(routines,day,options={}){
 const {history=[],today=null}=options;
 const out=[],cyclicGroups=new Map();
 for(const item of routines){
  if(isCyclicSchedule(item.groupSchedule)&&item.payload.groupId){
   let g=cyclicGroups.get(item.payload.groupId);
   if(!g){g={schedule:item.groupSchedule,items:[]};cyclicGroups.set(item.payload.groupId,g)}
   g.items.push(item);
   continue;
  }
  const p=item.payload,exceptions=p.scheduleExceptions||[],base=exceptions.find(x=>x.originalDate===day);
  function add(originalDate,time,exception){out.push({key:occurrenceKey(item.id,originalDate),originalDate,date:day,time,minutes:p.plannedMinutes||null,item,exception:!!exception,cancelled:!!exception?.cancelled})}
  if(p.days.includes(dateFromKey(day).getDay())&&!base)add(day,p.time,null);
  for(const x of exceptions){if(x.date===day)add(x.originalDate,x.time,x)}
 }
 for(const [groupId,{schedule,items}] of cyclicGroups){
  const slot=resolveCycleDay({schedule,groupRoutines:items,history,day,today});
  const cycleInfo=slot?{groupId,mode:slot.mode,advanceMode:slot.advanceMode,stepIndex:slot.stepIndex,totalSteps:slot.totalSteps,nextRoutineId:slot.nextRoutineId,canUndo:slot.canUndo,lastAdjustment:slot.lastAdjustment}:null;
  if(slot){
   const item=slot.routine,exceptions=item.payload.scheduleExceptions||[],base=exceptions.find(x=>x.originalDate===day);
   if(!base)out.push({key:occurrenceKey(item.id,day),originalDate:day,date:day,time:slot.time,minutes:slot.plannedMinutes,item,exception:false,cancelled:false,cycleInfo});
  }
  for(const item of items){
   for(const x of item.payload.scheduleExceptions||[]){
    if(x.date===day){
     const sameDayCycle=slot&&slot.routine.id===item.id&&x.originalDate===day&&!x.cancelled?cycleInfo:null;
     out.push({key:occurrenceKey(item.id,x.originalDate),originalDate:x.originalDate,date:day,time:x.time,minutes:schedule.plannedMinutes??item.payload.plannedMinutes??null,item,exception:true,cancelled:!!x.cancelled,cycleInfo:sameDayCycle});
    }
   }
  }
 }
 return out.sort((a,b)=>a.time.localeCompare(b.time)||a.item.payload.name.localeCompare(b.item.payload.name,'pt-BR'));
}

export function timeline(routines,history,draft,day,now){const today=dateKey(now),used=new Set(),explicit=new Map();for(const w of history){if(w.payload.occurrenceKey&&!explicit.has(w.payload.occurrenceKey))explicit.set(w.payload.occurrenceKey,w)}const reserved=new Set([...explicit.values()].map(w=>w.id));const rows=projectDay(routines,day,{history,today}).map(o=>{let w=explicit.get(o.key);if(!w&&!o.cancelled)w=history.find(x=>!x.payload.occurrenceKey&&!used.has(x.id)&&!reserved.has(x.id)&&x.payload.routineId===o.item.id&&dateKey(x.payload.startedAt)===day);if(w)used.add(w.id);const active=draft&&(draft.payload.occurrenceKey===o.key||!draft.payload.occurrenceKey&&draft.payload.routineId===o.item.id&&dateKey(draft.payload.startedAt)===day);const start=atTime(day,o.time),end=o.minutes?start+o.minutes*60000:null;return {...o,workout:w,status:w?'completed':active?'active':o.cancelled?'cancelled':day<today?'unrecorded':now>=start&&day===today?'pending':'scheduled',start,end}});for(const w of history){if(used.has(w.id)||dateKey(w.payload.startedAt)!==day)continue;if(w.payload.occurrenceKey&&rows.some(o=>o.key===w.payload.occurrenceKey))continue;const p=w.payload;rows.push({key:'history:'+w.id,originalDate:day,date:day,time:new Date(p.startedAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}),minutes:null,item:null,workout:w,status:'completed',start:p.startedAt,end:p.endedAt})}return rows.sort((a,b)=>a.start-b.start||a.key.localeCompare(b.key))}
export function freeState(rows,now){const remaining=rows.filter(r=>r.status==='scheduled'||r.status==='pending'),current=remaining.find(r=>r.start<=now&&r.end!==null&&now<r.end),next=remaining.find(r=>r.start>now);return {current:current||null,next:next||null,remaining:remaining.length,pending:remaining.filter(r=>r.status==='pending').length}}
export function changeException(payload,originalDate,date,time,cancelled=false){const xs=(payload.scheduleExceptions||[]).filter(x=>x.originalDate!==originalDate);if(xs.length>=200)throw Error('Limite de alterações da agenda.');return [...xs,{originalDate,date,time,cancelled}]}

 // Compact views show upcoming occurrences, not a backlog. A known duration can keep
 // a current slot visible; unknown duration is never inferred beyond its start minute.
export function upcomingAgenda(routines,history,draft,now,limit=2){
 const today=dateKey(now),days=new Set(Array.from({length:28},(_,i)=>addDays(today,i)));
 for(const r of routines)for(const e of r.payload.scheduleExceptions||[])if(e.date>=today&&!e.cancelled)days.add(e.date);
 const rows=[];for(const day of [...days].sort()){
 for(const o of timeline(routines,history,draft,day,now)){
 if(!o.item||!['scheduled','pending'].includes(o.status))continue;
 if(o.start>=now||o.start<=now&&now<(o.end??o.start+60000))rows.push(o);
 }
 if(rows.length>=limit)break;
 }
 return rows.sort((a,b)=>a.start-b.start||a.key.localeCompare(b.key)).slice(0,limit);
}
export function homeAgendaRows(routines,history,draft,selectedDate,now,density){
 const day=density===2?(selectedDate||dateKey(now)):dateKey(now);
 // Density only limits the chronological prefix of the civil day's timeline.
 const rows=timeline(routines,history,draft,day,now);
 return density===2?rows:rows.slice(0,density+1);
}

// Present civil dates independently of the browser's native picker locale.
export function formatDateBR(key){return isDateKey(key)?key.split('-').reverse().join('/') : ''}

// One occurrence, not the whole recurring routine. Legacy cancelled exceptions remain readable.
export function occurrenceSlot(payload,originalDate,context=null){
 const e=(payload.scheduleExceptions||[]).find(x=>x.originalDate===originalDate);
 if(e)return {date:e.date,time:e.time,cancelled:e.cancelled};
 if(!isDateKey(originalDate))return null;
 if(context&&isCyclicSchedule(context.groupSchedule)){
  const slot=resolveCycleDay({schedule:context.groupSchedule,groupRoutines:context.groupRoutines||[{id:context.routineId,payload}],history:context.history||[],day:originalDate,today:context.today||dateKey(Date.now())});
  if(slot&&slot.routine.id===context.routineId)return {date:originalDate,time:slot.time,cancelled:false};
  return null;
 }
 if(!payload.days.includes(dateFromKey(originalDate).getDay()))return null;
 return {date:originalDate,time:payload.time,cancelled:false};
}
export function sameSlot(a,b){return !!a&&!!b&&a.date===b.date&&a.time===b.time&&a.cancelled===b.cancelled}
export function applyScheduleChange(payload,operation,context=null){
 const current=occurrenceSlot(payload,operation.originalDate,context);
 if(sameSlot(current,operation.desired))return {status:'unchanged',payload};
 if(!sameSlot(current,operation.base))return {status:'conflict',payload};
 return {status:'changed',payload:{...payload,scheduleExceptions:changeException(payload,operation.originalDate,operation.desired.date,operation.desired.time,false)}};
}
export function projectScheduleChanges(items,operations=[],contextBase=null){
 return items.map(item=>{
 if(item.kind!=='routine')return item;
 let payload=item.payload;
 const context=isCyclicSchedule(item.groupSchedule)?{routineId:item.id,groupSchedule:item.groupSchedule,groupRoutines:items.filter(x=>x.kind==='routine'&&x.payload.groupId===item.payload.groupId),history:contextBase?.history||[],today:contextBase?.today||dateKey(Date.now())}:null;
 for(const op of operations.filter(x=>x.routineId===item.id&&x.state!=='blocked')){
 // Local projection never mutates the confirmed revision or unrelated fields.
 try{const r=applyScheduleChange(payload,op,context);if(r.status==='changed')payload=r.payload}catch{}
 }
 return payload===item.payload?item:{...item,payload};
 });
}
export function canChangeOccurrence(o,today){return !!o.item&&o.date>=today&&!['completed','active','cancelled','unrecorded'].includes(o.status)}

// Agenda entry actions are separate from execution. Viewing is always read-only.
export function agendaActions(o,today,draft){
 if(!o||(!o.item&&!o.workout))return [];
 const actions=['view'];
 if(!o.item||draft||o.date<today||!['scheduled','pending'].includes(o.status))return actions;
 if(o.item.payload.modality==='Boxer'){
 if(o.date===today)actions.push('complete');
 }else actions.push('start');
 if(o.cycleInfo){
  actions.push('skip','reorder');
  if(o.cycleInfo.canUndo)actions.push('undoCycle');
 }
 return actions;
}
export function resolveAgendaEntry(routines,history,draft,entry,now){
 if(!entry)return null;
 if(!entry.item){
 const workout=history.find(w=>w.id===entry.workout?.id);
 return workout?{...entry,workout,status:'completed'}:null;
 }
 const item=routines.find(r=>r.id===entry.item.id);
 const context=item&&isCyclicSchedule(item.groupSchedule)?{routineId:item.id,groupSchedule:item.groupSchedule,groupRoutines:routines.filter(r=>r.payload.groupId===item.payload.groupId),history,today:dateKey(now)}:null;
 const slot=item&&occurrenceSlot(item.payload,entry.originalDate,context);
 if(!slot)return null;
 const scope=context?context.groupRoutines:[item];
 return timeline(scope,history,draft,slot.date,now).find(o=>o.key===entry.key)||null;
}
