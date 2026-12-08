'use client';
import {useState,useRef,useEffect} from 'react';
import {Timer,Check,Trash2,MoreHorizontal,Plus,ArrowUp,ArrowDown,RefreshCw,Settings,ListX} from 'lucide-react';
import {types,fmtTime,newSet} from '../lib/model.mjs';
import {previousValues,suggestions,confirmedValues} from '../lib/execution.mjs';
import {MetricInput,displayMetric,labelFor} from './fields';
import {ActionSheet} from './navigation-sheet';
function LiveRow({e,s,i,history,clock,restUntil,restSetId,revealed,onReveal,onChange,onComplete,onDelete,onSkip,onError}){
 const gesture=useRef(null),suppress=useRef(0),[invalid,setInvalid]=useState({});
 const previous=previousValues(history,e,i),hint=suggestions(e,s,previous),fields=types[e.type].fields,active=restSetId===s.id&&restUntil>clock;
 function pointerDown(ev){if(ev.pointerType==='mouse'&&ev.button!==0)return;gesture.current={id:ev.pointerId,x:ev.clientX,y:ev.clientY,swipe:false}}
 function pointerMove(ev){const g=gesture.current;if(!g||g.id!==ev.pointerId)return;const dx=ev.clientX-g.x,dy=ev.clientY-g.y;if(!g.swipe&&Math.abs(dy)>16&&Math.abs(dy)>Math.abs(dx)){gesture.current=null;return}if(Math.abs(dx)>16&&Math.abs(dx)>Math.abs(dy)*1.4){g.swipe=true;try{ev.currentTarget.setPointerCapture(ev.pointerId)}catch{}if(ev.cancelable)ev.preventDefault()}}
 function pointerUp(ev){const g=gesture.current;gesture.current=null;if(!g||g.id!==ev.pointerId||!g.swipe)return;suppress.current=Date.now()+400;const dx=ev.clientX-g.x;if(dx<-32)onReveal(true);else if(dx>32)onReveal(false)}
 function confirmSet(){if(s.done){onComplete(s.id,false,s.values);return}if(Object.values(invalid).some(Boolean)){onError('Confira os valores da série.');return}const values=confirmedValues(e,s,previous);if(!values){onError('Preencha os campos da série.');return}onComplete(s.id,true,values)}
 return <div className={'execution-row '+(s.done?'is-done ':'')+(revealed?'is-revealed':'')} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={()=>{gesture.current=null}} onClickCapture={ev=>{if(Date.now()<suppress.current){ev.preventDefault();ev.stopPropagation()}}}>
 <button className={'row-rest '+(active?'is-running':'')} disabled={!active} onClick={()=>onSkip(s.id)} aria-label={active?'Pular descanso da série '+(i+1):'Descanso da série '+(i+1)} title={active?'Pular descanso':undefined}>{active?<span>{fmtTime(Math.ceil((restUntil-clock)/1000)).slice(3)}</span>:<Timer size={20} strokeWidth={1.65}/>}</button>
 {fields.map(k=><MetricInput key={s.id+k} field={k} value={s.values[k]} placeholder={displayMetric(k,hint[k])||undefined} label={e.name+' série '+(i+1)+' '+labelFor(k,e)} onValue={v=>onChange(s.id,k,v)} onInvalid={bad=>setInvalid(old=>({...old,[k]:bad}))}/>)}
 {revealed?<button className="row-delete" disabled={e.sets.length<=1} aria-label={'Excluir série '+(i+1)} onClick={()=>onDelete(s.id)}><Trash2 size={21}/></button>:<button className={'row-check '+(s.done?'is-checked':'')} aria-label={(s.done?'Desmarcar':'Concluir')+' série '+(i+1)+' de '+e.name} aria-pressed={s.done} onClick={confirmSet}><Check size={23} strokeWidth={2}/></button>}
 </div>
}
export default function LiveExercise({exercise:e,history,clock,restUntil,restSetId,onSkip,onChange,onRemove,onMove,onReplace,onComplete,onError,first,last}){
 const [menu,setMenu]=useState(false),[settings,setSettings]=useState(false),[revealed,setRevealed]=useState(null),[deleteMode,setDeleteMode]=useState(false);
 const fields=types[e.type].fields;
 function changeSet(id,k,v){onChange({...e,sets:e.sets.map(s=>{if(s.id!==id)return s;const values={...s.values};if(v===undefined)delete values[k];else values[k]=v;return {...s,values,done:false}})})}
 function removeSet(id){if(e.sets.length<=1){onError('Mantenha uma série.');return}const s=e.sets.find(x=>x.id===id);if(s?.done&&!confirm('Excluir esta série concluída?'))return;onChange({...e,sets:e.sets.filter(x=>x.id!==id)});setRevealed(null)}
 const options=[['settings','Descanso',Timer],...(!first?[['up','Subir',ArrowUp]]:[]),...(!last?[['down','Descer',ArrowDown]]:[]),['replace','Substituir',RefreshCw],['sets','Excluir série',ListX],['remove','Remover exercício',Trash2]];
 function select(action){setMenu(false);if(action==='settings')setSettings(v=>!v);if(action==='up')onMove(-1);if(action==='down')onMove(1);if(action==='replace')onReplace();if(action==='remove')onRemove();if(action==='sets'){setDeleteMode(v=>!v);setRevealed(null)}}
 return <section className="execution-exercise"><div className="execution-exercise-head"><h2>{e.name}</h2><button className="iconbutton" aria-label={'Opções de '+e.name} aria-haspopup="dialog" onClick={()=>setMenu(true)}><MoreHorizontal size={24}/></button></div>
 {settings&&<div className="execution-settings"><label>Descanso<MetricInput field="seconds" value={e.rest} onValue={v=>onChange({...e,rest:Math.min(1800,v||0)})} label={'Descanso de '+e.name}/></label>{fields.includes('distance')&&<label>Unidade<select value={e.unit} onChange={ev=>{const unit=ev.target.value;if(unit===e.unit)return;const mult=unit==='km'?0.001:1000;onChange({...e,unit,sets:e.sets.map(s=>({...s,target:{...s.target,...(s.target.distance===undefined?{}:{distance:s.target.distance*mult})},values:{...s.values,...(s.values.distance===undefined?{}:{distance:s.values.distance*mult})}}))})}}><option value="m">Metros</option><option value="km">Quilômetros</option></select></label>}<button className="textbutton wide" onClick={()=>setSettings(false)}>Concluir</button></div>}
 <div className="execution-table" style={{'--metric-count':fields.length}}><div className="execution-row execution-labels"><span aria-label="Descanso"><Timer size={17} strokeWidth={1.65}/></span>{fields.map(k=><span key={k}>{labelFor(k,e)}</span>)}<span>{deleteMode?<Trash2 size={17}/>:<Check size={17}/>}</span></div>{e.sets.map((s,i)=><LiveRow key={s.id} e={e} s={s} i={i} history={history} clock={clock} restUntil={restUntil} restSetId={restSetId} revealed={deleteMode||revealed===s.id} onReveal={v=>{setDeleteMode(false);setRevealed(v?s.id:null)}} onChange={changeSet} onComplete={onComplete} onDelete={removeSet} onSkip={onSkip} onError={onError}/>)}</div>
 {deleteMode&&<button className="textbutton wide" onClick={()=>setDeleteMode(false)}>Concluir edição</button>}
 <button className="execution-add-set wide" disabled={e.sets.length>=40} onClick={()=>{const s=newSet();s.target={...e.sets.at(-1)?.target};onChange({...e,sets:[...e.sets,s]});setDeleteMode(false);setRevealed(null)}}><Plus size={18}/> Adicionar série</button>
 {menu&&<ActionSheet title={e.name} options={options} onSelect={select} onClose={()=>setMenu(false)}/>}</section>
}
