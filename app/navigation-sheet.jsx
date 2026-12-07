'use client';
import {useEffect,useRef,useState} from 'react';
import {Grid2X2,House,Dumbbell,History,UserRound,X} from 'lucide-react';
export function MenuButton({onClick}){return <button className="menu-trigger iconbutton" aria-label="Abrir menu" aria-haspopup="dialog" onClick={onClick}><Grid2X2 size={24}/></button>}
const destinations=[['Hoje','Hoje',House],['Treinar','Rotinas',Dumbbell],['Histórico','Histórico',History],['Perfil','Perfil',UserRound]];
export default function NavigationSheet({current,onNavigate,onClose}){
const dialog=useRef(null),timer=useRef(null),closing=useRef(false),touch=useRef(null),choice=useRef(null),[leaving,setLeaving]=useState(false);
useEffect(()=>{const el=dialog.current,previous=document.activeElement,oldOverflow=document.body.style.overflow;el.showModal();document.body.style.overflow='hidden';return()=>{clearTimeout(timer.current);if(el.open)el.close();document.body.style.overflow=oldOverflow;if(!choice.current&&previous?.isConnected)previous.focus({preventScroll:true})}},[]);
function dismiss(destination=null){if(closing.current)return;closing.current=true;choice.current=destination;setLeaving(true);const delay=window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:240;timer.current=setTimeout(()=>{if(dialog.current?.open)dialog.current.close();if(destination)onNavigate(destination);else onClose()},delay)}
return <dialog ref={dialog} className={'navigation-sheet '+(leaving?'sheet-leaving':'')} aria-labelledby="navigation-title" onCancel={e=>{e.preventDefault();dismiss()}} onClick={e=>{if(e.target===dialog.current){const r=dialog.current.getBoundingClientRect();if(e.clientY<r.top||e.clientX<r.left||e.clientX>r.right||e.clientY>r.bottom)dismiss()}}}>
<div className="sheet-header"><div className="sheet-handle-area" aria-hidden="true" onPointerDown={e=>{touch.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId)}} onPointerUp={e=>{if(touch.current!==null&&e.clientY-touch.current>40)dismiss();touch.current=null}} onPointerCancel={()=>{touch.current=null}}><span className="sheet-handle"/></div><h2 id="navigation-title" className="sr-only">Navegação</h2><button className="iconbutton sheet-close" aria-label="Fechar menu" onClick={()=>dismiss()} autoFocus><X size={22}/></button></div>
<nav className="sheet-grid" aria-label="Menu principal">{destinations.map(([id,label,Icon])=><button key={id} aria-current={current===id?'page':undefined} onClick={()=>dismiss(id)}><span className="sheet-icon"><Icon size={28} strokeWidth={1.7}/></span><span>{label}</span></button>)}</nav></dialog>
}
