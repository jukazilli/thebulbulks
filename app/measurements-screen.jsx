'use client';
import {useState,useEffect,useRef,useId,useMemo} from 'react';
import Body from 'react-muscle-highlighter';
import {Plus,Minus,Ruler,ChevronRight,X,UserRound} from 'lucide-react';
import {localDateTime} from '../lib/weight.mjs';
import {
 BODY_PARTS,
 BODY_CALLOUTS,
 PART_BY_KEY,
 SLUG_TO_PART,
 parseCm,
 formatCm,
 formatTickerDelta,
 summarizeParts,
 buildHighlighterData
} from '../lib/measurements.mjs';
import './measurements.css';

const periods=[['30D',30],['90D',90],['1A',365],['Tudo',0]];
const dateLabel=(v,options={day:'numeric',month:'short',year:'numeric'})=>new Date(v).toLocaleDateString('pt-BR',options);

function Ticker({diffMm,compact=false}){
 const t=formatTickerDelta(diffMm);
 if(!t)return null;
 return <span className={'meas-ticker '+t.direction}>{t.arrow}{compact?'':' '}{t.text}</span>;
}

function Sheet({title,onClose,children,busy}){
 const ref=useRef(null),timer=useRef(null),closing=useRef(false),touch=useRef(null),latest=useRef(onClose),[leaving,setLeaving]=useState(false),id=useId();
 latest.current=onClose;
 useEffect(()=>{
  const el=ref.current,prev=document.activeElement,oldOverflow=document.body.style.overflow;
  el.showModal();
  document.body.style.overflow='hidden';
  return()=>{clearTimeout(timer.current);if(el.open)el.close();document.body.style.overflow=oldOverflow;if(prev?.isConnected)prev.focus({preventScroll:true})};
 },[]);
 function dismiss(){
  if(closing.current||busy)return;
  closing.current=true;
  setLeaving(true);
  const delay=window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:200;
  timer.current=setTimeout(()=>{
   if(ref.current?.open)ref.current.close();
   latest.current?.();
  },delay);
 }
 return <dialog ref={ref} className={'navigation-sheet measurements-sheet'+(leaving?' sheet-leaving':'')} aria-labelledby={id} onCancel={e=>{e.preventDefault();dismiss()}} onClick={e=>{if(e.target===ref.current){const r=ref.current.getBoundingClientRect();if(e.clientY<r.top||e.clientX<r.left||e.clientX>r.right||e.clientY>r.bottom)dismiss()}}}>
  <div className="sheet-header">
   <div className="sheet-handle-area" aria-hidden="true" onPointerDown={e=>{touch.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId)}} onPointerUp={e=>{if(touch.current!==null&&e.clientY-touch.current>40)dismiss();touch.current=null}} onPointerCancel={()=>{touch.current=null}}><span className="sheet-handle"/></div>
   <button className="iconbutton sheet-close" aria-label="Fechar" disabled={busy||leaving} onClick={dismiss}><X size={22}/></button>
  </div>
  <h2 id={id}>{title}</h2>
  {children}
 </dialog>;
}

function MeasurementChart({part,partSummary}){
 const [selected,setSelected]=useState(null);
 const id=useId();
 const isBilateral=part.bilateral;
 const primarySeries=isBilateral?partSummary.right.filtered:partSummary.filtered;
 const secondarySeries=isBilateral?partSummary.left.filtered:[];
 const allSeries=[...primarySeries,...secondarySeries];

 useEffect(()=>setSelected(null),[part.key,primarySeries.length,secondarySeries.length]);

 if(!allSeries.length){
  return <div className="meas-chart-empty"><Ruler size={22}/><p>Nenhum registro neste período.</p></div>;
 }

 const values=allSeries.map(r=>r.value_mm);
 const lo=Math.min(...values),hi=Math.max(...values),pad=Math.max(10,Math.round((hi-lo)*0.16)),min=lo-pad,max=hi+pad;
 const times=allSeries.map(r=>Date.parse(r.measured_at));
 const first=Math.min(...times),last=Math.max(...times);
 const x=t=>last===first?190:44+(t-first)/(last-first)*292;
 const y=mm=>12+(max-mm)/(max-min)*122;

 const ptsPrimary=primarySeries.map(r=>({r,x:x(Date.parse(r.measured_at)),y:y(r.value_mm)}));
 const ptsSecondary=secondarySeries.map(r=>({r,x:x(Date.parse(r.measured_at)),y:y(r.value_mm)}));
 const allPts=[...ptsPrimary,...ptsSecondary];
 const chosen=allPts.find(p=>p.r.id===selected)?.r||null;

 function choose(e){
  const rect=e.currentTarget.getBoundingClientRect();
  const px=(e.clientX-rect.left)*350/rect.width,py=(e.clientY-rect.top)*162/rect.height;
  let best=allPts[0],bestDist=Infinity;
  for(const p of allPts){
   const d=Math.hypot(p.x-px,p.y-py);
   if(d<bestDist){bestDist=d;best=p}
  }
  if(best)setSelected(best.r.id);
 }

 return <>
  {isBilateral&&<div className="meas-chart-legend">
   <span><i className="legend-dot right"/>Direito</span>
   <span><i className="legend-dot left"/>Esquerdo</span>
  </div>}
  <svg className="meas-chart" viewBox="0 0 350 162" role="img" aria-label={'Gráfico de evolução de '+part.label} onPointerDown={choose}>
   <defs>
    <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
     <stop stopColor="#80b5ff" stopOpacity=".2"/>
     <stop offset="1" stopColor="#80b5ff" stopOpacity="0"/>
    </linearGradient>
   </defs>
   {[0,1,2,3].map(i=>{
    const mm=max-(max-min)*i/3;
    return <g key={i}>
     <line x1="44" x2="336" y1={y(mm)} y2={y(mm)} stroke="#343842" strokeDasharray="3 4"/>
     <text x="38" y={y(mm)+4} textAnchor="end" fill="#b9c0cc" fontSize="10">{formatCm(Math.round(mm))}</text>
    </g>;
   })}
   {ptsPrimary.length>1&&<>
    <polygon points={ptsPrimary[0].x+',134 '+ptsPrimary.map(p=>p.x+','+p.y).join(' ')+' '+ptsPrimary.at(-1).x+',134'} fill={'url(#'+id+')'}/>
    <polyline points={ptsPrimary.map(p=>p.x+','+p.y).join(' ')} stroke="#80b5ff" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" fill="none"/>
   </>}
   {ptsSecondary.length>1&&<polyline points={ptsSecondary.map(p=>p.x+','+p.y).join(' ')} stroke="#75d6a5" strokeWidth="2.2" strokeDasharray="4 4" strokeLinejoin="round" strokeLinecap="round" fill="none"/>}
   {ptsPrimary.map((p,i)=><circle key={p.r.id} cx={p.x} cy={p.y} r={p.r.id===selected||i===ptsPrimary.length-1?4.5:2.5} fill="#80b5ff"/>)}
   {ptsSecondary.map((p,i)=><circle key={p.r.id} cx={p.x} cy={p.y} r={p.r.id===selected||i===ptsSecondary.length-1?4.2:2.4} fill="#75d6a5"/>)}
   <text x={last===first?190:44} y="153" textAnchor={last===first?'middle':'start'} fontSize="10" fill="#b9c0cc">{dateLabel(first,{day:'numeric',month:'short'})}</text>
   {last!==first&&<text x="336" y="153" textAnchor="end" fontSize="10" fill="#b9c0cc">{dateLabel(last,{day:'numeric',month:'short'})}</text>}
  </svg>
  {chosen&&<p className="meas-chart-selected">{dateLabel(chosen.measured_at)} · {chosen.side==='left'?'Esq ':chosen.side==='right'?'Dir ':''}{formatCm(chosen.value_mm)} cm</p>}
 </>;
}

export default function MeasurementsScreen({userId,connected,onBack}){
 const [data,setData]=useState(null),[error,setError]=useState(''),[sheetError,setSheetError]=useState(''),[busy,setBusy]=useState(false),[reload,setReload]=useState(0);
 const [viewSide,setViewSide]=useState('front'),[gender,setGender]=useState('male');
 const [period,setPeriod]=useState(30),[sheet,setSheet]=useState(null),[showAllHistory,setShowAllHistory]=useState(false);
 const [form,setForm]=useState({}),[batchForm,setBatchForm]=useState(null),[feedback,setFeedback]=useState('');
 const lock=useRef(false);

 useEffect(()=>{
  try{
   const saved=localStorage.getItem('bulbulks:body-gender:'+userId);
   if(saved==='male'||saved==='female')setGender(saved);
  }catch{}
 },[userId]);

 const request=async(body,signal)=>{
  const r=await fetch('/api/measurements',{method:body?'POST':'GET',cache:'no-store',signal,headers:{'Content-Type':'application/json','X-Bulbulks-Account':userId},...(body?{body:JSON.stringify(body)}:{})});
  const j=await r.json();
  if(!r.ok)throw Error(j.error||'Não foi possível concluir.');
  return j;
 };

 useEffect(()=>{
  if(!connected){setData(null);return}
  const abort=new AbortController();
  setError('');
  request(null,abort.signal).then(d=>{if(!abort.signal.aborted)setData(d)}).catch(e=>{if(!abort.signal.aborted)setError(e.message)});
  return()=>abort.abort();
 },[connected,userId,reload]);

 const entries=data?.entries||[];
 const summary=useMemo(()=>summarizeParts(entries,period),[entries,period]);
 const highlighterData=useMemo(()=>buildHighlighterData(summary,sheet?.type==='region'?sheet.partKey:null,sheet?.type==='region'?sheet.focusSide:null),[summary,sheet]);

 function toggleGender(){
  const next=gender==='male'?'female':'male';
  setGender(next);
  try{localStorage.setItem('bulbulks:body-gender:'+userId,next)}catch{}
 }

 function openRegion(partKey,focusSide=null,customSummary=null){
  const part=PART_BY_KEY[partKey];
  if(!part)return;
  const s=(customSummary||summary)[partKey];
  setSheetError('');
  setFeedback('');
  setShowAllHistory(false);
  if(part.bilateral){
   setForm({
    editing:null,
    left:s.left.latest?formatCm(s.left.latest.value_mm):'',
    right:s.right.latest?formatCm(s.right.latest.value_mm):'',
    when:localDateTime(new Date()),
    note:''
   });
  }else{
   setForm({
    editing:null,
    center:s.latest?formatCm(s.latest.value_mm):'',
    when:localDateTime(new Date()),
    note:''
   });
  }
  setSheet({type:'region',partKey,focusSide});
 }

 function openBatch(){
  setSheetError('');
  setFeedback('');
  const values={};
  for(const p of BODY_PARTS){
   const s=summary[p.key];
   if(p.bilateral){
    values[p.key+':left']='';
    values[p.key+':right']='';
   }else{
    values[p.key+':center']='';
   }
  }
  setBatchForm({when:localDateTime(new Date()),note:'',values});
  setSheet({type:'batch'});
 }

 function startEditEntry(entry){
  setSheetError('');
  setForm({
   editing:entry,
   editValue:formatCm(entry.value_mm),
   when:localDateTime(new Date(entry.measured_at)),
   note:entry.note||''
  });
 }

 function cancelEditEntry(){
  if(sheet?.type==='region')openRegion(sheet.partKey,sheet.focusSide);
 }

 function closeSheet(){
  if(!lock.current){setSheet(null);setSheetError('')}
 }

 async function save(body,closeAfter=true){
  if(lock.current||!connected)return;
  lock.current=true;
  setBusy(true);
  setSheetError('');
  try{
   const d=await request(body);
   setData(d);
   setFeedback('Salvo.');
   if(closeAfter)setSheet(null);
   else if(sheet?.type==='region')openRegion(sheet.partKey,sheet.focusSide,summarizeParts(d.entries||[],period));
  }catch(e){
   setSheetError(e.message);
  }finally{
   lock.current=false;
   setBusy(false);
  }
 }

 function adjustField(fieldKey,deltaMm){
  const cur=parseCm(form[fieldKey]);
  const base=cur??500;
  const next=Math.max(50,Math.min(3000,base+deltaMm));
  setForm(f=>({...f,[fieldKey]:formatCm(next)}));
 }

 function submitRegion(e){
  e.preventDefault();
  const part=PART_BY_KEY[sheet.partKey];
  const when=new Date(form.when);
  if(!Number.isFinite(+when)||+when>Date.now()+60000){setSheetError('Confira a data e o horário da medida.');return}
  if(form.editing){
   const mm=parseCm(form.editValue);
   if(!mm){setSheetError('Informe uma medida válida em cm (ex.: 39,5).');return}
   save({action:'entry',id:form.editing.id,part:form.editing.part,side:form.editing.side,value_mm:mm,measured_at:when.toISOString(),note:form.note||''},false);
   return;
  }
  const items=[];
  if(part.bilateral){
   const hasL=String(form.left||'').trim().length>0;
   const hasR=String(form.right||'').trim().length>0;
   if(!hasL&&!hasR){setSheetError('Informe ao menos um lado (Esquerdo ou Direito).');return}
   if(hasL){
    const mm=parseCm(form.left);
    if(!mm){setSheetError('Confira a medida do lado esquerdo.');return}
    items.push({id:crypto.randomUUID(),part:part.key,side:'left',value_mm:mm,measured_at:when.toISOString(),note:form.note||''});
   }
   if(hasR){
    const mm=parseCm(form.right);
    if(!mm){setSheetError('Confira a medida do lado direito.');return}
    items.push({id:crypto.randomUUID(),part:part.key,side:'right',value_mm:mm,measured_at:when.toISOString(),note:form.note||''});
   }
  }else{
   const mm=parseCm(form.center);
   if(!mm){setSheetError('Informe uma medida válida em cm (ex.: 104,0).');return}
   items.push({id:crypto.randomUUID(),part:part.key,side:'center',value_mm:mm,measured_at:when.toISOString(),note:form.note||''});
  }
  save({action:'batch',entries:items},true);
 }

 function submitBatch(e){
  e.preventDefault();
  const when=new Date(batchForm.when);
  if(!Number.isFinite(+when)||+when>Date.now()+60000){setSheetError('Confira a data e o horário.');return}
  const entriesToSave=[];
  for(const p of BODY_PARTS){
   const sides=p.bilateral?['left','right']:['center'];
   for(const side of sides){
    const raw=String(batchForm.values[p.key+':'+side]||'').trim();
    if(!raw)continue;
    const mm=parseCm(raw);
    if(!mm){setSheetError('Valor inválido em '+p.shortLabel+(side==='left'?' (Esq)':side==='right'?' (Dir)':'')+'.');return}
    entriesToSave.push({id:crypto.randomUUID(),part:p.key,side,value_mm:mm,measured_at:when.toISOString(),note:batchForm.note||''});
   }
  }
  if(!entriesToSave.length){setSheetError('Preencha pelo menos uma medida para salvar.');return}
  save({action:'batch',entries:entriesToSave},true);
 }

 const activePart=sheet?.type==='region'?PART_BY_KEY[sheet.partKey]:null;
 const activeSummary=activePart?summary[activePart.key]:null;
 const parsedLeft=activePart?.bilateral?parseCm(form.left):null;
 const parsedRight=activePart?.bilateral?parseCm(form.right):null;
 const liveDiffMm=parsedLeft&&parsedRight?Math.abs(parsedLeft-parsedRight):activeSummary?.asymmetryMm??null;

 const callouts=BODY_CALLOUTS[viewSide]||[];

 return <main className="destination-main meas-main">
  <header className="destination-header">
   <h1>Medidas <small className="meas-unit-badge">cm</small></h1>
   <button className="iconbutton meas-plus" aria-label="Registrar várias medidas" disabled={!connected||!data} onClick={openBatch}><Plus size={25}/></button>
  </header>

  {!connected?<p className="muted">Conecte-se à internet para acessar suas medidas corporais.</p>:!data?<div className="flat-empty">{error?<><p role="alert">{error}</p><button className="textbutton" onClick={()=>setReload(n=>n+1)}>Tentar novamente</button></>:<p>Carregando…</p>}</div>:<>
   <div className="meas-toolbar">
    <div className="meas-side-toggle" role="group" aria-label="Vista do corpo">
     <button type="button" aria-pressed={viewSide==='front'} onClick={()=>setViewSide('front')}>Frente</button>
     <button type="button" aria-pressed={viewSide==='back'} onClick={()=>setViewSide('back')}>Verso</button>
    </div>
    <button type="button" className="meas-gender-btn" aria-label={'Silhueta: '+(gender==='male'?'Masculina':'Feminina')+'. Toque para alternar'} onClick={toggleGender}>
     <UserRound size={18}/><span>{gender==='male'?'Masc':'Fem'}</span>
    </button>
   </div>

   <section className="meas-map-wrap" aria-label="Mapa corporal de medidas">
    <div key={viewSide+'-'+gender} className="meas-map-stage">
     <div className="meas-body-figure">
      <Body
       data={highlighterData}
       side={viewSide}
       gender={gender}
       scale={1.45}
       border="#454e5e"
       defaultFill="#232832"
       defaultStroke="#3b4454"
       defaultStrokeWidth={0.9}
       onBodyPartPress={(b,clickedSide)=>{
        const key=SLUG_TO_PART[b?.slug];
        if(key)openRegion(key,clickedSide||null);
       }}
      />
     </div>

     <svg className="meas-leader-svg" viewBox="0 0 360 440" aria-hidden="true">
      {callouts.map(c=>{
       const part=PART_BY_KEY[c.key];
       const s=summary[c.key];
       const hasVal=part.bilateral?!!(s.left.latest||s.right.latest):!!s.latest;
       const isLeft=c.side==='left';
       const endX=isLeft?102:258;
       const elbowX=isLeft?Math.min(c.ax-12,118):Math.max(c.ax+12,242);
       return <g key={c.key} className={hasVal?'meas-leader is-recorded':'meas-leader'}>
        <polyline points={`${c.ax},${c.ay} ${elbowX},${c.ly} ${endX},${c.ly}`} fill="none" strokeDasharray="2 3"/>
        <circle cx={c.ax} cy={c.ay} r="3"/>
       </g>;
      })}
     </svg>

     {callouts.map(c=>{
      const part=PART_BY_KEY[c.key];
      const s=summary[c.key];
      const hasVal=part.bilateral?!!(s.left.latest||s.right.latest):!!s.latest;
      return <button
       type="button"
       key={c.key}
       className={'meas-callout meas-callout-'+c.side+(hasVal?' is-recorded':'')}
       style={{top:(c.ly/440*100).toFixed(2)+'%'}}
       onClick={()=>openRegion(c.key)}
      >
       <span className="meas-callout-label">{part.shortLabel}</span>
       {part.bilateral?(
        hasVal?<span className="meas-callout-bilateral">
         {s.left.latest&&<span className="meas-callout-side"><small>E</small><strong>{formatCm(s.left.latest.value_mm)}</strong><Ticker diffMm={s.left.lastDeltaMm} compact/></span>}
         {s.right.latest&&<span className="meas-callout-side"><small>D</small><strong>{formatCm(s.right.latest.value_mm)}</strong><Ticker diffMm={s.right.lastDeltaMm} compact/></span>}
        </span>:<span className="meas-callout-empty">—</span>
       ):(
        s.latest?<span className="meas-callout-val"><strong>{formatCm(s.latest.value_mm)}</strong><Ticker diffMm={s.lastDeltaMm}/></span>:<span className="meas-callout-empty">—</span>
       )}
      </button>;
     })}
    </div>
   </section>
   {feedback&&<p role="status" className="muted meas-feedback">{feedback}</p>}
  </>}

  {sheet?.type==='region'&&activePart&&activeSummary&&<Sheet title={activePart.label} onClose={closeSheet} busy={busy}>
   <MeasurementChart part={activePart} partSummary={activeSummary}/>
   <div className="meas-periods">{periods.map(([label,n])=><button type="button" key={label} aria-pressed={period===n} onClick={()=>setPeriod(n)}>{label}</button>)}</div>

   <form onSubmit={submitRegion} className="meas-form">
    {form.editing?<>
     <div className="line meas-editing-banner">
      <small>Editando registro{form.editing.side==='left'?' (Esquerdo)':form.editing.side==='right'?' (Direito)':''}</small>
      <button type="button" className="textbutton" onClick={cancelEditEntry}>Cancelar</button>
     </div>
     <label className="meas-field-label">Medida (cm)</label>
     <div className="meas-input-row">
      <button type="button" className="meas-step" aria-label="Diminuir 0,5 cm" disabled={busy} onClick={()=>adjustField('editValue',-5)}><Minus/></button>
      <input aria-label="Medida em centímetros" className="meas-value-input" inputMode="decimal" value={form.editValue} placeholder="0,0" onChange={e=>setForm(f=>({...f,editValue:e.target.value}))} required/>
      <button type="button" className="meas-step" aria-label="Aumentar 0,5 cm" disabled={busy} onClick={()=>adjustField('editValue',5)}><Plus/></button>
     </div>
    </>:activePart.bilateral?<>
     <div className="meas-bilateral-grid">
      <div className="meas-side-box" data-focused={sheet.focusSide==='left'||undefined}>
       <span className="meas-side-title">Esquerdo</span>
       <div className="meas-mini-stepper">
        <button type="button" className="meas-step" aria-label="Diminuir esquerdo 0,5 cm" disabled={busy} onClick={()=>adjustField('left',-5)}><Minus size={18}/></button>
        <input aria-label="Medida esquerda em centímetros" className="meas-cm-input" inputMode="decimal" value={form.left} placeholder="0,0" onChange={e=>setForm(f=>({...f,left:e.target.value}))}/>
        <button type="button" className="meas-step" aria-label="Aumentar esquerdo 0,5 cm" disabled={busy} onClick={()=>adjustField('left',5)}><Plus size={18}/></button>
       </div>
       <small className="muted">cm</small>
      </div>
      <div className="meas-side-box" data-focused={sheet.focusSide==='right'||undefined}>
       <span className="meas-side-title">Direito</span>
       <div className="meas-mini-stepper">
        <button type="button" className="meas-step" aria-label="Diminuir direito 0,5 cm" disabled={busy} onClick={()=>adjustField('right',-5)}><Minus size={18}/></button>
        <input aria-label="Medida direita em centímetros" className="meas-cm-input" inputMode="decimal" value={form.right} placeholder="0,0" onChange={e=>setForm(f=>({...f,right:e.target.value}))}/>
        <button type="button" className="meas-step" aria-label="Aumentar direito 0,5 cm" disabled={busy} onClick={()=>adjustField('right',5)}><Plus size={18}/></button>
       </div>
       <small className="muted">cm</small>
      </div>
     </div>
     {liveDiffMm!==null&&<p className="meas-asymmetry">Diferença atual: {formatCm(liveDiffMm)} cm</p>}
    </>:<>
     <label className="meas-field-label">Medida (cm)</label>
     <div className="meas-input-row">
      <button type="button" className="meas-step" aria-label="Diminuir 0,5 cm" disabled={busy} onClick={()=>adjustField('center',-5)}><Minus/></button>
      <input aria-label="Medida em centímetros" className="meas-value-input" inputMode="decimal" value={form.center} placeholder="0,0" onChange={e=>setForm(f=>({...f,center:e.target.value}))} required/>
      <button type="button" className="meas-step" aria-label="Aumentar 0,5 cm" disabled={busy} onClick={()=>adjustField('center',5)}><Plus/></button>
     </div>
    </>}

    <label>Data e horário<input type="datetime-local" required value={form.when} onChange={e=>setForm(f=>({...f,when:e.target.value}))}/></label>
    <label>Observação (opcional)<textarea maxLength={500} rows={2} placeholder="Ex.: contraído, em jejum" value={form.note} onChange={e=>setForm(f=>({...f,note:e.target.value}))}/></label>
    {sheetError&&<p role="alert" className="error">{sheetError}</p>}
    <button type="submit" className="primary wide meas-save" disabled={busy||!connected}>{busy?'Salvando…':form.editing?'Salvar alteração':'Salvar'}</button>
    {form.editing&&<button type="button" className="textbutton danger wide" disabled={busy} onClick={()=>{if(confirm('Excluir esta medida?'))save({action:'delete',id:form.editing.id},false)}}>Excluir medida</button>}
   </form>

   {activeSummary.entries.length>0&&<div className="meas-history">
    <div className="line"><strong>Registros recentes</strong>{activeSummary.entries.length>5&&<button type="button" className="textbutton" onClick={()=>setShowAllHistory(v=>!v)}>{showAllHistory?'Ver menos':'Ver todos'}</button>}</div>
    {(showAllHistory?activeSummary.entries:activeSummary.entries.slice(0,5)).map(r=><button type="button" key={r.id} className="meas-history-row" onClick={()=>startEditEntry(r)}>
     <span className="grow">
      {dateLabel(r.measured_at)}{r.side==='left'?' · Esq':r.side==='right'?' · Dir':''}
      {r.note&&<small>{r.note}</small>}
     </span>
     <strong>{formatCm(r.value_mm)} cm</strong>
     <ChevronRight size={16}/>
    </button>)}
   </div>}
  </Sheet>}

  {sheet?.type==='batch'&&batchForm&&<Sheet title="Check-in de medidas" onClose={closeSheet} busy={busy}>
   <form onSubmit={submitBatch} className="meas-form">
    <label>Data e horário<input type="datetime-local" required value={batchForm.when} onChange={e=>setBatchForm(b=>({...b,when:e.target.value}))}/></label>
    <div className="meas-batch-list">
     {BODY_PARTS.map(p=>{
      const s=summary[p.key];
      return <div className="meas-batch-item" key={p.key}>
       <strong>{p.label}</strong>
       {p.bilateral?<div className="meas-batch-pair">
        <label>Esq (cm)<input inputMode="decimal" placeholder={s.left.latest?formatCm(s.left.latest.value_mm):'0,0'} value={batchForm.values[p.key+':left']} onChange={e=>setBatchForm(b=>({...b,values:{...b.values,[p.key+':left']:e.target.value}}))}/></label>
        <label>Dir (cm)<input inputMode="decimal" placeholder={s.right.latest?formatCm(s.right.latest.value_mm):'0,0'} value={batchForm.values[p.key+':right']} onChange={e=>setBatchForm(b=>({...b,values:{...b.values,[p.key+':right']:e.target.value}}))}/></label>
       </div>:<label>Medida (cm)<input inputMode="decimal" placeholder={s.latest?formatCm(s.latest.value_mm):'0,0'} value={batchForm.values[p.key+':center']} onChange={e=>setBatchForm(b=>({...b,values:{...b.values,[p.key+':center']:e.target.value}}))}/></label>}
      </div>;
     })}
    </div>
    <label>Observação (opcional)<textarea maxLength={500} rows={2} placeholder="Ex.: avaliação mensal" value={batchForm.note} onChange={e=>setBatchForm(b=>({...b,note:e.target.value}))}/></label>
    {sheetError&&<p role="alert" className="error">{sheetError}</p>}
    <button type="submit" className="primary wide meas-save" disabled={busy||!connected}>{busy?'Salvando…':'Salvar medidas'}</button>
   </form>
  </Sheet>}
 </main>;
}
