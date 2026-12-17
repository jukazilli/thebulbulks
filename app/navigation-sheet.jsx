'use client';
import {useEffect,useRef,useState,useId} from 'react';
import {Grid2X2,LayoutGrid,House,Dumbbell,History,UserRound,X,Eye,Play,Check,Scale,Utensils,Ruler,SkipForward,ArrowLeftRight,Undo2} from 'lucide-react';
export function MenuButton({onClick}){return <button className="menu-trigger iconbutton" aria-label="Abrir menu" aria-haspopup="dialog" onClick={onClick}><Grid2X2 size={24}/></button>}
export const MORE_TABS=['Peso','Medidas','Histórico','Perfil'];
const moreDestinations=[['Peso','Peso',Scale],['Medidas','Medidas',Ruler],['Histórico','Histórico',History],['Perfil','Perfil',UserRound]];
const workoutActions={view:['Ver',Eye],start:['Iniciar',Play],complete:['Realizado',Check],skip:['Pular treino',SkipForward],reorder:['Trocar treino',ArrowLeftRight],undoCycle:['Desfazer troca',Undo2]};
function GridSheet({title,subtitle,options,current,alertId,onSelect,onClose,contextual=false,children}){
 const dialog=useRef(null),timer=useRef(null),closing=useRef(false),touch=useRef(null),latest=useRef({onSelect,onClose}),[leaving,setLeaving]=useState(false),titleId=useId();
 latest.current={onSelect,onClose};
 useEffect(()=>{const el=dialog.current,previous=document.activeElement,oldOverflow=document.body.style.overflow;el.showModal();document.body.style.overflow='hidden';return()=>{clearTimeout(timer.current);if(el.open)el.close();document.body.style.overflow=oldOverflow;if(previous?.isConnected)previous.focus({preventScroll:true})}},[]);
 function dismiss(destination=null){if(closing.current)return;closing.current=true;setLeaving(true);const delay=window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:200;timer.current=setTimeout(()=>{if(dialog.current?.open)dialog.current.close();if(destination)latest.current.onSelect(destination);else latest.current.onClose()},delay)}
 return <dialog ref={dialog} className={'navigation-sheet '+(contextual?'workout-sheet ':'')+(leaving?'sheet-leaving':'')} aria-labelledby={titleId} onCancel={e=>{e.preventDefault();dismiss()}} onClick={e=>{if(e.target===dialog.current){const r=dialog.current.getBoundingClientRect();if(e.clientY<r.top||e.clientX<r.left||e.clientX>r.right||e.clientY>r.bottom)dismiss()}}}>
 <div className="sheet-header"><div className="sheet-handle-area" aria-hidden="true" onPointerDown={e=>{touch.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId)}} onPointerUp={e=>{if(touch.current!==null&&e.clientY-touch.current>40)dismiss();touch.current=null}} onPointerCancel={()=>{touch.current=null}}><span className="sheet-handle"/></div><button className="iconbutton sheet-close" aria-label="Fechar menu" onClick={()=>dismiss()} autoFocus><X size={22}/></button></div>
 <div className={contextual?'workout-sheet-heading':'more-sheet-heading'}><h2 id={titleId}>{title}</h2>{subtitle&&<p>{subtitle}</p>}</div>
 {children}{options.length>0&&<div className="sheet-grid" role={contextual?'group':'navigation'} aria-label={contextual?'Opções do treino':'Mais opções'} data-count={options.length}>{options.map(([id,label,Icon])=><button key={id} disabled={leaving} aria-current={!contextual&&current===id?'page':undefined} data-action={id} data-alert={!contextual&&alertId===id?'true':undefined} onClick={()=>dismiss(id)}><span className="sheet-icon"><Icon size={28} strokeWidth={1.7}/></span><span>{label}</span></button>)}</div>}</dialog>
}
export function BottomTabBar({current,moreOpen,hasDraft,syncAlert,onNavigate,onMore}){
 const isMore=moreOpen||MORE_TABS.includes(current);
 const tabs=[['Hoje','Hoje',House],['Treinar','Rotinas',Dumbbell],['Dieta','Dieta',Utensils]];
 return <nav className="app-tabbar" aria-label="Navegação principal">
  {tabs.map(([id,label,Icon])=><button key={id} type="button" aria-current={current===id&&!moreOpen?'page':undefined} onClick={()=>onNavigate(id)}>
   <span className="tab-icon-wrap"><Icon size={21} strokeWidth={1.9}/>{id==='Hoje'&&hasDraft&&<span className="tab-dot active-dot" aria-hidden="true"/>}</span>
   <span>{label}</span>
  </button>)}
  <button type="button" aria-current={isMore?'page':undefined} aria-haspopup="dialog" aria-expanded={moreOpen} onClick={onMore}>
   <span className="tab-icon-wrap"><LayoutGrid size={21} strokeWidth={1.9}/>{syncAlert&&<span className="tab-dot alert-dot" aria-hidden="true"/>}</span>
   <span>Mais</span>
  </button>
 </nav>;
}
export default function NavigationSheet({current,syncAlert,onNavigate,onClose}){
 return <GridSheet title="Mais" options={moreDestinations} current={current} alertId={syncAlert?'Perfil':null} onSelect={onNavigate} onClose={onClose}/>
}
export function ActionSheet({title,options,onSelect,onClose,children}){return <GridSheet title={title} options={options} onSelect={onSelect} onClose={onClose} contextual>{children}</GridSheet>}
export function WorkoutSheet({name,subtitle,actions,onSelect,onClose}){
 return <GridSheet title={name} subtitle={subtitle} options={actions.map(id=>[id,...workoutActions[id]])} onSelect={onSelect} onClose={onClose} contextual/>
}
