'use client';
import {useState} from 'react';
import {ArrowLeft,Check,Trash2} from 'lucide-react';
import {ActionSheet} from './navigation-sheet';
const options=[['back','Voltar',ArrowLeft],['finish','Finalizar treino',Check],['remove','Cancelar treino',Trash2]];
export default function ExecutionActions({busy,onBack,onFinish,onCancel}){
 const [open,setOpen]=useState(false);
 function select(action){setOpen(false);if(busy)return;if(action==='back')onBack();else if(action==='finish')onFinish();else if(action==='remove')onCancel()}
 return <><footer className="execution-actions-footer"><button className="primary wide" disabled={busy} aria-haspopup="dialog" onClick={()=>setOpen(true)}>Ações</button></footer>{open&&<ActionSheet title="Ações" options={options} onSelect={select} onClose={()=>setOpen(false)}/>}</>
}
