'use client';
import {useState,useEffect,useRef,useId} from 'react';
import {Archive,ArchiveRestore,Plus,Play,House,MoreHorizontal,Pencil,Trash2,Folder,ChevronDown,ChevronRight,ArrowUp,ArrowDown} from 'lucide-react';
import {ActionSheet} from './navigation-sheet';
import {modalityIcons} from './home-agenda';
import DateTimeField from './date-time-field';
import {modalities,weekdays} from '../lib/model.mjs';
import {dateKey} from '../lib/agenda.mjs';
import {routineCards} from '../lib/routine-groups.mjs';
import {isCyclicSchedule,addDaysCivil,sortWeekdaysMondayFirst} from '../lib/cycle-schedule.mjs';

const week=[1,2,3,4,5,6,0];

function GroupForm({group,groupWorkouts=[],onSave,onClose,busy}){
 const initialSched=group?.payload.schedule||null;
 const [name,setName]=useState(group?.payload.name||'');
 const [modality,setModality]=useState(group?.payload.modality||'Musculação');
 const [scheduleKind,setScheduleKind]=useState(initialSched?.mode||'weekly');
 const [advanceMode,setAdvanceMode]=useState(initialSched?.advanceMode||'completion');
 const [time,setTime]=useState(initialSched?.time||'12:00');
 const [plannedMinutes,setPlannedMinutes]=useState(initialSched?.plannedMinutes!=null?String(initialSched.plannedMinutes):'');
 const [startDate,setStartDate]=useState(initialSched?.startDate||dateKey(Date.now()));
 const [endDate,setEndDate]=useState(initialSched?.endDate||'');
 const [days,setDays]=useState(initialSched?.mode==='cycle'?initialSched.days:[1,2,3,4,5]);
 const [sequence,setSequence]=useState(()=>initialSched?.mode==='cycle'?initialSched.sequence.filter(id=>groupWorkouts.some(w=>w.id===id)):groupWorkouts.map(w=>w.id));
 const [weeks,setWeeks]=useState(()=>{
  if(initialSched?.mode==='weekly_cycles')return initialSched.weeks.map(w=>({...w}));
  if(!groupWorkouts.length)return [{}];
  return [Object.fromEntries([1,2,3,4,5].map((d,i)=>[String(d),groupWorkouts[i%groupWorkouts.length].id]))];
 });
 const [localError,setLocalError]=useState('');

 const workoutMap=new Map(groupWorkouts.map(w=>[w.id,w]));

 function moveSeq(idx,dir){
  const target=idx+dir;
  if(target<0||target>=sequence.length)return;
  const next=[...sequence];
  [next[idx],next[target]]=[next[target],next[idx]];
  setSequence(next);
 }

 function updateWeekSlot(wkIdx,dayKey,val){
  setWeeks(prev=>prev.map((wk,i)=>{
   if(i!==wkIdx)return wk;
   const next={...wk};
   if(val)next[dayKey]=val;else delete next[dayKey];
   return next;
  }));
 }

 function submit(e){
  e.preventDefault();
  setLocalError('');
  if(!name.trim())return;
  if(scheduleKind==='weekly'){
   onSave({name:name.trim(),modality,schedule:null});
   return;
  }
  if(!startDate||!/^\d{4}-\d{2}-\d{2}$/.test(startDate)){setLocalError('Informe a data de início.');return}
  if(endDate&&endDate<startDate){setLocalError('A data final deve ser igual ou posterior ao início.');return}
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)){setLocalError('Informe um horário válido.');return}
  const mins=plannedMinutes?Math.min(1440,Math.max(1,Math.floor(Number(plannedMinutes)))):null;
  const preservedAdjustments=initialSched?.adjustments?.length?{adjustments:initialSched.adjustments}:{};
  if(scheduleKind==='cycle'){
   if(!days.length){setLocalError('Selecione ao menos um dia da semana.');return}
   onSave({
    name:name.trim(),
    modality,
    schedule:{
     mode:'cycle',
     advanceMode,
     days:sortWeekdaysMondayFirst(days),
     time,
     plannedMinutes:mins,
     startDate,
     endDate:endDate||null,
     sequence:sequence.filter(id=>workoutMap.has(id)),
     ...preservedAdjustments
    }
   });
   return;
  }
  const cleanedWeeks=weeks.map(wk=>Object.fromEntries(Object.entries(wk).filter(([,v])=>v&&workoutMap.has(v))));
  if(!cleanedWeeks.some(wk=>Object.keys(wk).length>0)){
   setLocalError(groupWorkouts.length?'Defina ao menos um dia nos ciclos semanais.':'Adicione os treinos primeiro ou use Ciclo contínuo.');
   return;
  }
  onSave({
   name:name.trim(),
   modality,
   schedule:{
    mode:'weekly_cycles',
    advanceMode,
    time,
    plannedMinutes:mins,
    startDate,
    endDate:endDate||null,
    weeks:cleanedWeeks,
    ...preservedAdjustments
   }
  });
 }

 return <ActionSheet title={group?'Editar rotina':'Nova rotina'} options={[]} onClose={onClose}>
  <form className="exercise-description-form cycle-group-form" onSubmit={submit}>
   <label>Nome<input value={name} maxLength={100} required onChange={e=>setName(e.target.value)} placeholder="Nome da rotina"/></label>
   {!group&&<label>Modalidade<select value={modality} onChange={e=>setModality(e.target.value)}>{modalities.map(m=><option key={m}>{m}</option>)}</select></label>}
   <label>Programação
    <select value={scheduleKind} onChange={e=>{setLocalError('');setScheduleKind(e.target.value)}}>
     <option value="weekly">Fixa por treino (semanal)</option>
     <option value="cycle">Ciclo contínuo (A → B → C → D)</option>
     <option value="weekly_cycles">Ciclos semanais (grade)</option>
    </select>
   </label>
   {scheduleKind!=='weekly'&&<div className="cycle-config-block">
    <label>Se faltar um dia
     <select value={advanceMode} onChange={e=>setAdvanceMode(e.target.value)}>
      <option value="completion">Manter treino pendente (fila)</option>
      <option value="calendar">Seguir calendário fixo</option>
     </select>
    </label>
    <div className="agenda-edit-fields">
     <label>Horário<DateTimeField type="time" required value={time} onChange={v=>{if(v)setTime(v)}}/></label>
     <label>Duração (min)<input type="number" inputMode="numeric" min={1} max={1440} value={plannedMinutes} placeholder="Opcional" onChange={e=>setPlannedMinutes(e.target.value)}/></label>
    </div>
    <div className="agenda-edit-fields">
     <label>Início<DateTimeField type="date" required value={startDate} onChange={v=>{if(v)setStartDate(v)}}/></label>
     <label>Término (opcional)<DateTimeField type="date" min={startDate} value={endDate} onChange={v=>setEndDate(v)}/></label>
    </div>
    {startDate&&<div className="cycle-presets">
     <button type="button" className="chip-btn" onClick={()=>setEndDate(addDaysCivil(startDate,12*7-1))}>12 semanas</button>
     <button type="button" className="chip-btn" onClick={()=>setEndDate(addDaysCivil(startDate,26*7-1))}>26 semanas (6m)</button>
     <button type="button" className="chip-btn" onClick={()=>setEndDate('')}>Sem fim</button>
    </div>}
    {scheduleKind==='cycle'&&<>
     <label>Dias da semana</label>
     <div className="days">{week.map(i=><button type="button" key={i} aria-pressed={days.includes(i)} onClick={()=>setDays(days.includes(i)?days.filter(x=>x!==i):[...days,i])}>{weekdays[i]}</button>)}</div>
     {groupWorkouts.length>0&&<div className="cycle-sequence-box">
      <small>Ordem do ciclo</small>
      {sequence.map((id,idx)=>{
       const w=workoutMap.get(id);if(!w)return null;
       return <div className="cycle-seq-row" key={id+'-'+idx}>
        <span className="grow"><strong>{idx+1}. {w.payload.name}</strong></span>
        <button type="button" className="iconbutton" aria-label="Mover acima" disabled={idx===0} onClick={()=>moveSeq(idx,-1)}><ArrowUp size={17}/></button>
        <button type="button" className="iconbutton" aria-label="Mover abaixo" disabled={idx===sequence.length-1} onClick={()=>moveSeq(idx,1)}><ArrowDown size={17}/></button>
        <button type="button" className="iconbutton" aria-label="Remover do ciclo" onClick={()=>setSequence(sequence.filter((_,j)=>j!==idx))}><Trash2 size={17}/></button>
       </div>;
      })}
      <div className="cycle-add-row">
       {groupWorkouts.map(w=><button type="button" key={w.id} className="chip-btn" onClick={()=>setSequence([...sequence,w.id])}>+ {w.payload.name}</button>)}
      </div>
     </div>}
    </>}
    {scheduleKind==='weekly_cycles'&&<div className="cycle-weeks-box">
     {!groupWorkouts.length&&<small className="muted">Adicione os treinos da rotina antes de preencher os ciclos semanais.</small>}
     {weeks.map((wk,wkIdx)=><div className="cycle-week-card" key={wkIdx}>
      <div className="line"><strong>Ciclo {wkIdx+1}</strong>{weeks.length>1&&<button type="button" className="iconbutton" aria-label={'Remover ciclo '+(wkIdx+1)} onClick={()=>setWeeks(weeks.filter((_,j)=>j!==wkIdx))}><Trash2 size={17}/></button>}</div>
      <div className="cycle-week-grid">
       {week.map(d=><label key={d} className="cycle-day-select">{weekdays[d]}<select value={wk[String(d)]||''} onChange={e=>updateWeekSlot(wkIdx,String(d),e.target.value)}><option value="">Descanso</option>{groupWorkouts.map(w=><option key={w.id} value={w.id}>{w.payload.name}</option>)}</select></label>)}
      </div>
     </div>)}
     {weeks.length<12&&<button type="button" className="textbutton wide" onClick={()=>setWeeks([...weeks,{...(weeks[weeks.length-1]||{})}])}><Plus size={17}/> Adicionar semana de ciclo</button>}
    </div>}
   </div>}
   {localError&&<p role="alert" className="error">{localError}</p>}
   <button className="primary wide" type="submit" disabled={busy||!name.trim()}>{group?'Concluir':'Adicionar treino'}</button>
  </form>
 </ActionSheet>;
}

function cycleBadge(schedule){
 if(!isCyclicSchedule(schedule))return '';
 const kind=schedule.mode==='weekly_cycles'?`${schedule.weeks.length} ciclos sem.`:'Ciclo contínuo';
 const adv=schedule.advanceMode==='calendar'?'Calendário':'Fila';
 return `${kind} · ${adv} · ${schedule.time}`;
}

function childSummary(w,groupSchedule){
 if(isCyclicSchedule(groupSchedule)){
  if(groupSchedule.mode==='cycle'){
   const positions=(groupSchedule.sequence||[]).map((id,idx)=>id===w.id?idx+1:null).filter(Boolean);
   return (positions.length?`Passo ${positions.join(', ')} do ciclo`:'Fora da sequência')+' · '+groupSchedule.time;
  }
  const hits=[];
  (groupSchedule.weeks||[]).forEach((wk,wi)=>{
   week.forEach(d=>{if(wk?.[String(d)]===w.id)hits.push(`C${wi+1} ${weekdays[d]}`)});
  });
  return (hits.length?hits.join(' · '):'Fora dos ciclos')+' · '+groupSchedule.time;
 }
 return week.filter(d=>w.payload.days.includes(d)).map(d=>weekdays[d]).join(' · ')+(w.payload.days.length?' · '+w.payload.time:'');
}

function RoutineCard({card,expanded,onToggle,onMenu,onView,onAdd,busy,connected,archived,restoreRef}){
 const {group,workouts,days}=card,p=group.payload,Icon=modalityIcons[p.modality]||Folder,id=useId(),editable=connected&&!busy&&!group.id.startsWith('legacy:');
 const badge=cycleBadge(p.schedule);
 return <article className="routine-card" data-modality={p.modality} data-expanded={expanded||undefined} ref={expanded?restoreRef:undefined}>
 <div className="routine-card-top"><button className="routine-card-toggle" aria-expanded={expanded} aria-controls={id} onClick={onToggle}>
 <span className="routine-card-name"><Icon className="modality-icon" data-modality={p.modality} size={23}/><strong>{p.name}</strong></span>
 <span className="routine-week" aria-label="Programação semanal">{week.map(d=><span key={d} data-active={days.includes(d)||undefined} aria-label={weekdays[d]+(days.includes(d)?', treino programado':', sem treino programado')}>{weekdays[d]}</span>)}</span>
 <span className="routine-card-bottom"><small>{workouts.length} {workouts.length===1?'treino':'treinos'}{badge?' · '+badge:''}</small><ChevronDown size={19} className="routine-chevron" aria-hidden="true"/></span>
 </button><button className="iconbutton routine-card-menu" disabled={!editable} aria-label={'Opções de '+p.name} aria-haspopup="dialog" onClick={()=>onMenu(group)}><MoreHorizontal size={23}/></button></div>
 <div className="routine-expansion" id={id} inert={!expanded} aria-hidden={!expanded}><div className="routine-expansion-inner"><div className="routine-children">
 {workouts.map(w=><div className="routine-child" key={w.id}><button className="routine-child-open" onClick={()=>onView(w)}><span><strong>{w.payload.name}</strong><small>{childSummary(w,p.schedule)}</small></span><ChevronRight size={18}/></button><button className="iconbutton routine-child-menu" aria-label={'Opções do treino '+w.payload.name} aria-haspopup="dialog" disabled={!editable} onClick={()=>onMenu(w)}><MoreHorizontal size={20}/></button></div>)}
 {!workouts.length&&<p className="muted routine-empty">Nenhum treino.</p>}
 {!archived&&!p.archived&&editable&&<button className="textbutton wide routine-add" onClick={()=>onAdd(group)}><Plus size={18}/> Adicionar treino</button>}
 </div></div></div></article>
}

export default function RoutineLibrary({groups,workouts,groupId,onGroup,onHome,onInstant,onCreateGroup,onEditGroup,onArchiveGroup,onDeleteGroup,onNewWorkout,onEditWorkout,onViewWorkout,onArchiveWorkout,onDeleteWorkout,busy,connected,notice,draft,onResume,archived,onArchived}){
 const [sheet,setSheet]=useState(null),[form,setForm]=useState(null),restoreRef=useRef(null),initialGroup=useRef(groupId);
 const list=routineCards(groups,workouts,archived),hasArchived=routineCards(groups,workouts,true).length>0;
 useEffect(()=>{if(initialGroup.current)restoreRef.current?.scrollIntoView({block:'nearest',behavior:'instant'})},[]);
 function select(id){const s=sheet;setSheet(null);if(!s)return;if(s.type==='now'){if(id==='instant')onInstant();else if(id==='home')onHome();else if(id==='new')setForm({group:null});return}const item=s.item,isGroup=item.kind==='group';if(id==='edit'){if(isGroup)setForm({group:item});else onEditWorkout(item)}else if(id==='archive'){if(isGroup)onArchiveGroup(item);else onArchiveWorkout(item)}else if(id==='remove'){if(isGroup)onDeleteGroup(item);else onDeleteWorkout(item)}}
 const formWorkouts=form?.group?workouts.filter(w=>w.payload.groupId===form.group.id&&!w.payload.archived):[];
 return <main className="library-main"><div className="routine-scroll"><header className="routine-heading"><h1>{archived?'Arquivados':'Rotinas'}</h1>{(hasArchived||archived)&&<button className="iconbutton" aria-label={archived?'Ver rotinas ativas':'Ver arquivados'} aria-pressed={archived} onClick={()=>{onGroup(null);onArchived(!archived)}}>{archived?<ArchiveRestore size={22}/>:<Archive size={22}/>}</button>}</header>{notice}<div className="routine-list">{list.map(card=><RoutineCard key={card.group.id} card={card} expanded={groupId===card.group.id} onToggle={()=>onGroup(groupId===card.group.id?null:card.group.id)} onMenu={item=>setSheet({type:'card',item})} onView={onViewWorkout} onAdd={onNewWorkout} busy={busy} connected={connected} archived={archived} restoreRef={restoreRef}/>)}</div>{!list.length&&<p className="muted flat-empty">{archived?'Nenhum item arquivado.':'Nenhuma rotina.'}</p>}</div>
 <footer className="routine-footer">{draft&&<button className="textbutton wide" onClick={onResume}>Retomar treino</button>}<button className="primary wide" aria-haspopup="dialog" onClick={()=>setSheet({type:'now'})}>Agora</button></footer>
 {sheet&&<ActionSheet title={sheet.type==='now'?'Agora':sheet.item.payload.name} options={sheet.type==='now'?[['instant','Treino instantâneo',Play],...(connected&&!busy?[['new','Nova rotina',Plus]]:[]),['home','Início',House]]:[['edit','Editar',Pencil],['archive',sheet.item.payload.archived?'Restaurar':'Arquivar',sheet.item.payload.archived?ArchiveRestore:Archive],['remove','Excluir',Trash2]]} onSelect={select} onClose={()=>setSheet(null)}/>}
 {form&&<GroupForm group={form.group} groupWorkouts={formWorkouts} busy={busy} onClose={()=>setForm(null)} onSave={async p=>{const g=form.group;const ok=await(g?onEditGroup(g,p):onCreateGroup(p));if(ok)setForm(null)}}/>}</main>
}
