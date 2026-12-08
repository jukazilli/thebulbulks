'use client';
import {useEffect} from 'react';
import {keyboardInsets,missingSafeInsets} from '../lib/viewport.mjs';
export default function SafeViewport({children}){
 useEffect(()=>{
 const root=document.documentElement,viewport=window.visualViewport;let frame=0;
 const probe=document.createElement('div');probe.style.cssText='position:fixed;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)';document.body.appendChild(probe);
 const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const update=()=>{const el=document.activeElement,editing=!!el?.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]),textarea,[contenteditable=true]');
 const value=viewport?keyboardInsets({layoutHeight:root.clientHeight||window.innerHeight,height:viewport.height,offsetTop:viewport.offsetTop,scale:viewport.scale,editing}):{top:0,bottom:0,open:false};
 const native=getComputedStyle(probe),guard=missingSafeInsets({iosStandalone:ios&&(navigator.standalone===true||window.matchMedia('(display-mode: standalone)').matches),portrait:screen.height>=screen.width,top:parseFloat(native.paddingTop),bottom:parseFloat(native.paddingBottom)});
 root.style.setProperty('--safe-top-fallback',guard.top+'px');root.style.setProperty('--safe-bottom-fallback',guard.bottom+'px');
 root.style.setProperty('--keyboard-top',value.top+'px');root.style.setProperty('--keyboard-bottom',value.bottom+'px');
 if(value.open)root.setAttribute('data-keyboard-open','');else root.removeAttribute('data-keyboard-open');
 };
 const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update)};
 viewport?.addEventListener('resize',schedule);viewport?.addEventListener('scroll',schedule);window.addEventListener('resize',schedule);document.addEventListener('focusin',schedule);document.addEventListener('focusout',schedule);schedule();
 return()=>{probe.remove();root.style.removeProperty('--safe-top-fallback');root.style.removeProperty('--safe-bottom-fallback');cancelAnimationFrame(frame);viewport?.removeEventListener('resize',schedule);viewport?.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);document.removeEventListener('focusin',schedule);document.removeEventListener('focusout',schedule);root.style.removeProperty('--keyboard-top');root.style.removeProperty('--keyboard-bottom');root.removeAttribute('data-keyboard-open')};
 },[]);
 return <div id="app-viewport">{children}</div>
}
