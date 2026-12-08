'use client';
import {useEffect,useState} from 'react';
import {ArrowLeft,Check,Trash2} from 'lucide-react';
import {ActionSheet} from './navigation-sheet';
const options=[['back','Voltar',ArrowLeft],['finish','Finalizar treino',Check],['remove','Cancelar treino',Trash2]];
export default function ExecutionActions({busy,onBack,onFinish,onCancel}){
 const [open,setOpen]=useState(false),[keyboard,setKeyboard]=useState(false);
 useEffect(()=>{const viewport=window.visualViewport;if(!viewport)return;const update=()=>{const el=document.activeElement,editing=el?.matches?.('input:not([type=checkbox]):not([type=radio]),textarea');setKeyboard(!!editing&&window.innerHeight-viewport.height>120)};viewport.addEventListener('resize',update);document.addEventListener('focusin',update);document.addEventListener('focusout',update);update();return()=>{viewport.removeEventListener('resize',update);document.removeEventListener('focusin',update);document.removeEventListener('focusout',update)}},[]);
 function select(action){setOpen(false);if(busy)return;if(action==='back')onBack();else if(action==='finish')onFinish();else if(action==='remove')onCancel()}
 return <><footer className="execution-actions-footer" data-keyboard={keyboard||undefined}><button className="primary wide" disabled={busy} aria-haspopup="dialog" onClick={()=>setOpen(true)}>Ações</button></footer>{open&&<ActionSheet title="Ações" options={options} onSelect={select} onClose={()=>setOpen(false)}/>}</>
}
