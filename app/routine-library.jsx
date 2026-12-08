'use client';
import {useState,useEffect,useRef,useId} from 'react';
import {Archive,ArchiveRestore,Plus,Play,House,MoreHorizontal,Pencil,Trash2,Folder,ChevronDown,ChevronRight} from 'lucide-react';
import {ActionSheet} from './navigation-sheet';
import {modalityIcons} from './home-agenda';
import {modalities,weekdays} from '../lib/model.mjs';
import {routineCards} from '../lib/routine-groups.mjs';
function GroupForm({group,onSave,onClose,busy}){const [name,setName]=useState(group?.payload.name||''),[modality,setModality]=useState(group?.payload.modality||'Musculação');return <ActionSheet title={group?'Editar rotina':'Nova rotina'} options={[]} onClose={onClose}><form className="exercise-description-form" onSubmit={e=>{e.preventDefault();if(name.trim())onSave({name:name.trim(),modality})}}><label>Nome<input value={name} maxLength={100} required onChange={e=>setName(e.target.value)} placeholder="Nome da rotina"/></label>{!group&&<label>Modalidade<select value={modality} onChange={e=>setModality(e.target.value)}>{modalities.map(m=><option key={m}>{m}</option>)}</select></label>}<button className="primary wide" type="submit" disabled={busy||!name.trim()}>{group?'Concluir':'Adicionar treino'}</button></form></ActionSheet>}

const week=[1,2,3,4,5,6,0];
function RoutineCard({card,expanded,onToggle,onMenu,onView,onAdd,busy,connected,archived,restoreRef}){
 const {group,workouts,days}=card,p=group.payload,Icon=modalityIcons[p.modality]||Folder,id=useId(),editable=connected&&!busy&&!group.id.startsWith('legacy:');
 return <article className="routine-card" data-modality={p.modality} data-expanded={expanded||undefined} ref={expanded?restoreRef:undefined}>
 <div className="routine-card-top"><button className="routine-card-toggle" aria-expanded={expanded} aria-controls={id} onClick={onToggle}>
 <span className="routine-card-name"><Icon className="modality-icon" data-modality={p.modality} size={23}/><strong>{p.name}</strong></span>
 <span className="routine-week" aria-label="Programação semanal">{week.map(d=><span key={d} data-active={days.includes(d)||undefined} aria-label={weekdays[d]+(days.includes(d)?', treino programado':', sem treino programado')}>{weekdays[d]}</span>)}</span>
 <span className="routine-card-bottom"><small>{workouts.length} {workouts.length===1?'treino':'treinos'}</small><ChevronDown size={19} className="routine-chevron" aria-hidden="true"/></span>
 </button><button className="iconbutton routine-card-menu" disabled={!editable} aria-label={'Opções de '+p.name} aria-haspopup="dialog" onClick={()=>onMenu(group)}><MoreHorizontal size={23}/></button></div>
 <div className="routine-expansion" id={id} inert={!expanded} aria-hidden={!expanded}><div className="routine-expansion-inner"><div className="routine-children">
 {workouts.map(w=><div className="routine-child" key={w.id}><button className="routine-child-open" onClick={()=>onView(w)}><span><strong>{w.payload.name}</strong><small>{week.filter(d=>w.payload.days.includes(d)).map(d=>weekdays[d]).join(' · ')}{w.payload.days.length?' · '+w.payload.time:''}</small></span><ChevronRight size={18}/></button><button className="iconbutton routine-child-menu" aria-label={'Opções do treino '+w.payload.name} aria-haspopup="dialog" disabled={!editable} onClick={()=>onMenu(w)}><MoreHorizontal size={20}/></button></div>)}
 {!workouts.length&&<p className="muted routine-empty">Nenhum treino.</p>}
 {!archived&&!p.archived&&editable&&<button className="textbutton wide routine-add" onClick={()=>onAdd(group)}><Plus size={18}/> Adicionar treino</button>}
 </div></div></div></article>
}
export default function RoutineLibrary({groups,workouts,groupId,onGroup,onHome,onInstant,onCreateGroup,onEditGroup,onArchiveGroup,onDeleteGroup,onNewWorkout,onEditWorkout,onViewWorkout,onArchiveWorkout,onDeleteWorkout,busy,connected,notice,draft,onResume,archived,onArchived}){
 const [sheet,setSheet]=useState(null),[form,setForm]=useState(null),restoreRef=useRef(null),initialGroup=useRef(groupId);
 const list=routineCards(groups,workouts,archived),hasArchived=routineCards(groups,workouts,true).length>0;
 useEffect(()=>{if(initialGroup.current)restoreRef.current?.scrollIntoView({block:'nearest',behavior:'instant'})},[]);
 function select(id){const s=sheet;setSheet(null);if(!s)return;if(s.type==='now'){if(id==='instant')onInstant();else if(id==='home')onHome();else if(id==='new')setForm({group:null});return}const item=s.item,isGroup=item.kind==='group';if(id==='edit'){if(isGroup)setForm({group:item});else onEditWorkout(item)}else if(id==='archive'){if(isGroup)onArchiveGroup(item);else onArchiveWorkout(item)}else if(id==='remove'){if(isGroup)onDeleteGroup(item);else onDeleteWorkout(item)}}
 return <main className="library-main"><div className="routine-scroll"><header className="routine-heading"><h1>{archived?'Arquivados':'Rotinas'}</h1>{(hasArchived||archived)&&<button className="iconbutton" aria-label={archived?'Ver rotinas ativas':'Ver arquivados'} aria-pressed={archived} onClick={()=>{onGroup(null);onArchived(!archived)}}>{archived?<ArchiveRestore size={22}/>:<Archive size={22}/>}</button>}</header>{notice}<div className="routine-list">{list.map(card=><RoutineCard key={card.group.id} card={card} expanded={groupId===card.group.id} onToggle={()=>onGroup(groupId===card.group.id?null:card.group.id)} onMenu={item=>setSheet({type:'card',item})} onView={onViewWorkout} onAdd={onNewWorkout} busy={busy} connected={connected} archived={archived} restoreRef={restoreRef}/>)}</div>{!list.length&&<p className="muted flat-empty">{archived?'Nenhum item arquivado.':'Nenhuma rotina.'}</p>}</div>
 <footer className="routine-footer">{draft&&<button className="textbutton wide" onClick={onResume}>Retomar treino</button>}<button className="primary wide" aria-haspopup="dialog" onClick={()=>setSheet({type:'now'})}>Agora</button></footer>
 {sheet&&<ActionSheet title={sheet.type==='now'?'Agora':sheet.item.payload.name} options={sheet.type==='now'?[['instant','Treino instantâneo',Play],...(connected&&!busy?[['new','Nova rotina',Plus]]:[]),['home','Início',House]]:[['edit','Editar',Pencil],['archive',sheet.item.payload.archived?'Restaurar':'Arquivar',sheet.item.payload.archived?ArchiveRestore:Archive],['remove','Excluir',Trash2]]} onSelect={select} onClose={()=>setSheet(null)}/>}
 {form&&<GroupForm group={form.group} busy={busy} onClose={()=>setForm(null)} onSave={async p=>{const g=form.group;const ok=await(g?onEditGroup(g,p):onCreateGroup(p));if(ok)setForm(null)}}/>}</main>
}
