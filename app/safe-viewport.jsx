'use client';
import {useEffect} from 'react';
import {keyboardInsets} from '../lib/viewport.mjs';
export default function SafeViewport({children}){
 useEffect(()=>{
 const root=document.documentElement,viewport=window.visualViewport;let frame=0;
 const update=()=>{const el=document.activeElement,editing=!!el?.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]),textarea,[contenteditable=true]');
 const value=viewport?keyboardInsets({layoutHeight:root.clientHeight||window.innerHeight,height:viewport.height,offsetTop:viewport.offsetTop,scale:viewport.scale,editing}):{top:0,bottom:0,open:false};
 root.style.setProperty('--keyboard-top',value.top+'px');root.style.setProperty('--keyboard-bottom',value.bottom+'px');
 if(value.open)root.setAttribute('data-keyboard-open','');else root.removeAttribute('data-keyboard-open');
 };
 const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update)};
 viewport?.addEventListener('resize',schedule);viewport?.addEventListener('scroll',schedule);window.addEventListener('resize',schedule);document.addEventListener('focusin',schedule);document.addEventListener('focusout',schedule);schedule();
 return()=>{cancelAnimationFrame(frame);viewport?.removeEventListener('resize',schedule);viewport?.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);document.removeEventListener('focusin',schedule);document.removeEventListener('focusout',schedule);root.style.removeProperty('--keyboard-top');root.style.removeProperty('--keyboard-bottom');root.removeAttribute('data-keyboard-open')};
 },[]);
 return <div id="app-viewport">{children}</div>
}
