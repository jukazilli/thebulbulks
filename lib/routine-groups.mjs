import {dateKey,projectDay} from './agenda.mjs';
export function activeTraining(items,groups){const map=new Map(groups.map(g=>[g.id,g.payload]));return items.filter(i=>{const p=i.payload,g=map.get(p.groupId);return !p.archived&&!g?.archived&&!g?.deleted})}
export function libraryGroups(groups,items){const ids=new Set(groups.map(g=>g.id));return [...groups,...items.filter(i=>!ids.has(i.payload.groupId)).map(i=>({id:'legacy:'+i.id,kind:'group',revision:0,payload:{name:i.payload.name,modality:i.payload.modality,archived:!!i.payload.archived,deleted:false}}))]}
export function inGroup(item,group){return item.payload.groupId===group.id||group.id==='legacy:'+item.id}
export function routineDays(group,items){if(group.payload.archived||group.payload.deleted)return [];return [...new Set(items.filter(w=>inGroup(w,group)&&!w.payload.archived).flatMap(w=>w.payload.days))].sort((a,b)=>(a+6)%7-(b+6)%7)}
export function routineCards(groups,items,archived=false){return libraryGroups(groups,items).filter(g=>!g.payload.deleted).map(group=>{const children=items.filter(w=>inGroup(w,group)),workouts=children.filter(w=>archived?(group.payload.archived||w.payload.archived):!w.payload.archived).sort((a,b)=>a.payload.name.localeCompare(b.payload.name,'pt-BR'));return {group,workouts,days:archived?[]:routineDays(group,children)}}).filter(c=>archived?(c.group.payload.archived||c.workouts.length>0):!c.group.payload.archived).sort((a,b)=>a.group.payload.name.localeCompare(b.group.payload.name,'pt-BR'))}
export function visibleGroups(groups,archived=false){return groups.filter(g=>!g.payload.deleted&&!!g.payload.archived===archived).sort((a,b)=>a.payload.name.localeCompare(b.payload.name,'pt-BR'))}
export function scheduleConflict(items,candidate,today=dateKey(Date.now())){
 const p=candidate.payload;if(p.archived)return null;
 const others=items.filter(x=>x.id!==candidate.id&&!x.payload.archived);
 const weekly=others.find(x=>x.payload.time===p.time&&x.payload.days.some(d=>p.days.includes(d)));if(weekly)return weekly.payload.name;
 const all=[...others,candidate],dates=new Set(all.flatMap(x=>(x.payload.scheduleExceptions||[]).map(e=>e.date)).filter(d=>d>=today));
 for(const day of dates){const rows=projectDay(all,day).filter(x=>!x.cancelled),seen=new Map();for(const row of rows){const prev=seen.get(row.time);if(prev&&(prev.item.id===candidate.id||row.item.id===candidate.id))return (prev.item.id===candidate.id?row:prev).item.payload.name;seen.set(row.time,row)}}
 return null
}
