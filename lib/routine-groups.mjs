import {dateKey,dateFromKey,projectDay} from './agenda.mjs';
import {isCyclicSchedule,cycleWeekdays,schedulesDateRangeOverlap} from './cycle-schedule.mjs';

export function activeTraining(items,groups){
 const map=new Map(groups.map(g=>[g.id,g.payload]));
 return items.reduce((out,i)=>{
  const p=i.payload,g=map.get(p.groupId);
  if(p.archived||g?.archived||g?.deleted)return out;
  out.push(isCyclicSchedule(g?.schedule)?{...i,groupSchedule:g.schedule}:i);
  return out;
 },[]);
}
export function libraryGroups(groups,items){const ids=new Set(groups.map(g=>g.id));return [...groups,...items.filter(i=>!ids.has(i.payload.groupId)).map(i=>({id:'legacy:'+i.id,kind:'group',revision:0,payload:{name:i.payload.name,modality:i.payload.modality,archived:!!i.payload.archived,deleted:false}}))]}
export function inGroup(item,group){return item.payload.groupId===group.id||group.id==='legacy:'+item.id}
export function routineDays(group,items){
 if(group.payload.archived||group.payload.deleted)return [];
 if(isCyclicSchedule(group.payload.schedule))return cycleWeekdays(group.payload.schedule);
 return [...new Set(items.filter(w=>inGroup(w,group)&&!w.payload.archived).flatMap(w=>w.payload.days))].sort((a,b)=>(a+6)%7-(b+6)%7);
}
export function routineCards(groups,items,archived=false){return libraryGroups(groups,items).filter(g=>!g.payload.deleted).map(group=>{const children=items.filter(w=>inGroup(w,group)),workouts=children.filter(w=>archived?(group.payload.archived||w.payload.archived):!w.payload.archived).sort((a,b)=>a.payload.name.localeCompare(b.payload.name,'pt-BR'));return {group,workouts,days:archived?[]:routineDays(group,children)}}).filter(c=>archived?(c.group.payload.archived||c.workouts.length>0):!c.group.payload.archived).sort((a,b)=>a.group.payload.name.localeCompare(b.group.payload.name,'pt-BR'))}
export function visibleGroups(groups,archived=false){return groups.filter(g=>!g.payload.deleted&&!!g.payload.archived===archived).sort((a,b)=>a.payload.name.localeCompare(b.payload.name,'pt-BR'))}

export function scheduleConflict(items,candidate,today=dateKey(Date.now())){
 const p=candidate.payload;if(p.archived)return null;
 const others=items.filter(x=>x.id!==candidate.id&&!x.payload.archived);
 const candCyclic=isCyclicSchedule(candidate.groupSchedule);
 if(candCyclic){
  const candDays=cycleWeekdays(candidate.groupSchedule),candTime=candidate.groupSchedule.time;
  for(const x of others){
   if(x.payload.groupId&&x.payload.groupId===p.groupId)continue;
   if(isCyclicSchedule(x.groupSchedule)){
    if(x.groupSchedule.time===candTime&&cycleWeekdays(x.groupSchedule).some(d=>candDays.includes(d))&&schedulesDateRangeOverlap(x.groupSchedule,candidate.groupSchedule))return x.payload.name;
   }else if(x.payload.time===candTime&&x.payload.days.some(d=>candDays.includes(d)))return x.payload.name;
  }
 }else{
  for(const x of others){
   if(isCyclicSchedule(x.groupSchedule)){
    if(x.payload.groupId&&x.payload.groupId===p.groupId)continue;
    if(x.groupSchedule.time===p.time&&cycleWeekdays(x.groupSchedule).some(d=>p.days.includes(d)))return x.payload.name;
   }else if(x.payload.time===p.time&&x.payload.days.some(d=>p.days.includes(d)))return x.payload.name;
  }
 }
 const all=[...others,candidate],dates=new Set(all.flatMap(x=>(x.payload.scheduleExceptions||[]).map(e=>e.date)).filter(d=>d>=today));
 for(const day of dates){
  const rows=projectDay(all,day,{today}).filter(x=>!x.cancelled),seen=new Map();
  for(const row of rows){
   const prev=seen.get(row.time);
   if(prev&&(prev.item.id===candidate.id||row.item.id===candidate.id))return (prev.item.id===candidate.id?row:prev).item.payload.name;
   seen.set(row.time,row);
  }
 }
 return null;
}

export function groupScheduleConflict(groups,items,candidateGroup,today=dateKey(Date.now())){
 const gp=candidateGroup?.payload;
 if(!gp||gp.archived||gp.deleted||!isCyclicSchedule(gp.schedule))return null;
 const candSched=gp.schedule,candDays=cycleWeekdays(candSched);
 const activeGroupMap=new Map(groups.filter(g=>!g.payload.deleted&&!g.payload.archived).map(g=>[g.id,g]));
 for(const g of activeGroupMap.values()){
  if(g.id===candidateGroup.id||!isCyclicSchedule(g.payload.schedule))continue;
  const hasChildren=items.some(w=>w.kind==='routine'&&w.payload.groupId===g.id&&!w.payload.archived);
  if(!hasChildren)continue;
  const otherSched=g.payload.schedule;
  if(otherSched.time===candSched.time&&cycleWeekdays(otherSched).some(d=>candDays.includes(d))&&schedulesDateRangeOverlap(otherSched,candSched))return g.payload.name;
 }
 for(const w of items){
  if(w.kind!=='routine'||w.payload.archived||w.payload.groupId===candidateGroup.id)continue;
  const g=activeGroupMap.get(w.payload.groupId);
  if(w.payload.groupId&&!g)continue;
  if(isCyclicSchedule(g?.payload.schedule))continue;
  if(w.payload.time===candSched.time&&w.payload.days.some(d=>candDays.includes(d)))return w.payload.name;
  for(const ex of w.payload.scheduleExceptions||[]){
   if(ex.cancelled||ex.date<today||ex.time!==candSched.time)continue;
   if(ex.date<candSched.startDate||(candSched.endDate&&ex.date>candSched.endDate))continue;
   if(candDays.includes(dateFromKey(ex.date).getDay()))return w.payload.name;
  }
 }
 return null;
}
