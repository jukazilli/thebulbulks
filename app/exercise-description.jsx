'use client';
import {useState,useId} from 'react';
import {ActionSheet} from './navigation-sheet';
export default function ExerciseDescription({exercise,onChange,onClose}){
 const [name,setName]=useState(exercise.name),[description,setDescription]=useState(exercise.description||''),id=useId();
 function submit(e){e.preventDefault();if(!name.trim())return;onChange({...exercise,name:name.trim(),description:description.trim()});onClose()}
 return <ActionSheet title="Editar exercício" options={[]} onClose={onClose}><form className="exercise-description-form" onSubmit={submit}><label htmlFor={id+'-name'}>Nome<input id={id+'-name'} required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label><label htmlFor={id+'-description'}>Descrição<textarea id={id+'-description'} rows={3} maxLength={500} value={description} placeholder="Opcional" onChange={e=>setDescription(e.target.value)}/></label><button className="primary wide" disabled={!name.trim()} type="submit">Concluir</button></form></ActionSheet>
}
