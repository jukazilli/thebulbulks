'use client';
import {useEffect,useState,useRef} from 'react';
import {ArrowLeft,Plus,ChevronLeft,ChevronRight,Check,Utensils,BookOpen,Apple,Trash2,ArrowUp,ArrowDown,Search,Target,CookingPot,ShoppingBasket,FileUp} from 'lucide-react';
import {civilDate,addDays,monday,parseDecimal,totals,portionNutrients,numberLabel,unitLabel,nutrientKeys,foodUnits} from '../lib/diet-model.mjs';
import {NumberField,DateField,TimeField,DurationField,UnitField,WeekdayField} from './diet-fields';
import DietLogistics from './diet-logistics';
import DietItemPicker from './diet-item-picker';
import DietFoodForm from './diet-food-form';
import DietExtraForm from './diet-extra-form';
import {mealNutrients} from '../lib/diet-portions.mjs';
import {actualItems,recipePortion} from '../lib/diet-consumption.mjs';
import {buildMealChecklist,rowNutrients,checklistTotals,checklistMatchesPlanned,buildConsumeItems} from '../lib/diet-meal-checklist.mjs';
import {formatDuration} from '../lib/diet-model.mjs';
import {sortDietMeals} from '../lib/diet-agenda.mjs';
import {formatWeight} from '../lib/weight.mjs';
import {readDietOffline,cacheDietDay,enqueueDietCompletion,dietOperations,discardDietConflict} from '../lib/offline/database';
import {projectDietCompletion} from '../lib/diet-offline.mjs';
import {syncDietConfirmations} from '../lib/diet-offline-sync';
import './diet.css';
const weekdays=['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];
const labels={energy_kcal:'Calorias',protein_g:'Proteínas',carbs_g:'Carboidratos',fat_g:'Gorduras'};
const zone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
const labelDate=s=>new Date(s+'T12:00:00Z').toLocaleDateString('pt-BR',{day:'numeric',month:'long',timeZone:'UTC'});
const dayHeading=s=>{const d=new Date(s+'T12:00:00Z');const w=d.toLocaleDateString('pt-BR',{weekday:'long',timeZone:'UTC'}).split('-')[0];const dm=d.toLocaleDateString('pt-BR',{day:'numeric',month:'short',timeZone:'UTC'}).replace('.','');return w.charAt(0).toUpperCase()+w.slice(1)+', '+dm};
const num=(v,d=1)=>numberLabel(v,d);
const metric=(v,unit)=>v?.complete?num(v.value)+' '+unit:v?.value>0?'≥ '+num(v.value)+' '+unit:'—';
const mealTimeTag=m=>/^\d{2}:\d{2}/.test(m.resolved?.label||'')?m.resolved.label:(m.schedule_type==='before_workout'?'Pré':m.schedule_type==='after_workout'?'Pós':'—');
const blankMeal=()=>({key:crypto.randomUUID(),name:'',schedule:{type:'fixed',time:'07:00:00'},items:[]});
const blankPlan=()=>({planId:crypto.randomUUID(),versionId:crypto.randomUUID(),name:'',effectiveFrom:civilDate(),weekdays:[1,2,3,4,5,6,7],meals:[blankMeal()]});
const blankFood=(name='')=>({id:crypto.randomUUID(),name,preparation:'packaged',basis_unit:'g',basis_quantity:'',energy_kcal:'',protein_g:'',carbs_g:'',fat_g:'',source:''});
const inputFood=f=>({...f,useServing:f.measures?.serving===f.basis_quantity,basis_quantity:String(f.basis_quantity),...Object.fromEntries(nutrientKeys.map(k=>[k,f[k]==null?'':String(f[k])]))});
const unitsFor=foodUnits;
function Metric({label,actual,planned,unit,hero=false,target=false}){
 const known=actual?.complete&&planned?.complete;
 const progress=known&&planned.value>0?Math.min(100,100*actual.value/planned.value):0;
 return <article className={'diet-metric '+(hero?'diet-hero':'')}><small>{label}</small><strong>{metric(actual,unit)}</strong><span className="muted">{planned?.complete?'de '+num(planned.value)+' '+unit+(target?' de meta':' planejados'):'Sem referência'}</span>{actual&&!actual.complete&&<small>Dados parciais</small>}{known&&planned.value>0&&target&&<small>{actual.value<planned.value?'Faltam '+num(planned.value-actual.value)+' '+unit:actual.value>planned.value?'Acima da meta em '+num(actual.value-planned.value)+' '+unit:'Meta atingida'}</small>}{known&&planned.value>0&&<progress aria-label={label+' · progresso'} max={100} value={progress}/>}</article>
}
export default function DietScreen({userId,connected,offlineEnabled=false,routines=[],groups=[],history=[],draft=null,clock,onBack,onWeight,initialDay,onSubScreenChange}){
 const [section,setSection]=useState('meals');
 const [day,setDay]=useState(()=>initialDay||civilDate()),[data,setData]=useState(null),[screen,setScreen]=useState('home'),[expanded,setExpanded]=useState(null),[food,setFood]=useState(null),[plan,setPlan]=useState(null),[mealPicker,setMealPicker]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[retry,setRetry]=useState(0);
 const [operations,setOperations]=useState([]);
 const [extra,setExtra]=useState(null),[importFile,setImportFile]=useState(null),[importConfirmed,setImportConfirmed]=useState(false);
 const [mealDraft,setMealDraft]=useState(null),[inlinePickerMealId,setInlinePickerMealId]=useState(null),[inlineNewFood,setInlineNewFood]=useState(null);
 const lock=useRef(false),generation=useRef(0),active=useRef(true);
 useEffect(()=>{active.current=true;return()=>{active.current=false;generation.current++}},[]);
 useEffect(()=>{onSubScreenChange?.(screen!=='home');return()=>onSubScreenChange?.(false)},[screen,onSubScreenChange]);
 const request=async({body,version,signal,target=day,endpoint=''}={})=>{
  const params=new URLSearchParams({day:target,zone:zone()});if(version)params.set('version',version);
  const r=await fetch('/api/diet'+endpoint+'?'+params,{method:body?'POST':'GET',cache:'no-store',signal,headers:{'X-Bulbulks-Account':userId,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const j=await r.json();if(!r.ok)throw Error(j.error||'Não foi possível concluir.');return j;
 };
 useEffect(()=>{const g=++generation.current,a=new AbortController();setError('');setExpanded(null);setMealDraft(null);setInlinePickerMealId(null);setInlineNewFood(null);setData(null);setOperations([]);setLoading(true);
  async function load(){try{
   if(!connected){setScreen('home');setSection('meals');if(!offlineEnabled)return;const local=await readDietOffline(userId,day);if(g===generation.current&&!a.signal.aborted){setOperations(local?.operations||[]);setData(projectDietCompletion(local?.snapshot,local?.operations||[]))}return}
   await syncDietConfirmations(userId,zone(),a.signal).catch(()=>{});if(a.signal.aborted)return;
   const d=await request({signal:a.signal}),ops=(await dietOperations(userId).catch(()=>[])).filter(o=>o.date===day);
   if(offlineEnabled)await cacheDietDay(userId,day,d).catch(()=>{});
   if(g===generation.current&&!a.signal.aborted){setOperations(ops);setData(projectDietCompletion(d,ops))}
  }catch(e){if(g===generation.current&&!a.signal.aborted)setError(e.message)}finally{if(g===generation.current&&!a.signal.aborted)setLoading(false)}}
  load();return()=>{generation.current++;a.abort()}},[day,userId,connected,offlineEnabled,retry]);
 async function confirmMeal(m,checked){
  if(lock.current||operations.some(o=>o.mealId===m.id&&o.date===day))return;
  if(connected){await mutate({action:'complete',mealId:m.id,date:day,completed:!checked});return}
  if(!offlineEnabled)return;lock.current=true;setBusy(true);setError('');
  try{const ops=await enqueueDietCompletion(userId,day,m.id,!checked,crypto.randomUUID());const local=await readDietOffline(userId,day);setOperations(ops);setData(projectDietCompletion(local?.snapshot,ops));setNotice('Refeição salva no dispositivo.');}catch(e){setError(e.message)}finally{lock.current=false;setBusy(false)}
 }
 async function discardConflict(op){if(!connected||busy)return;if(!confirm('Descartar a alteração local e manter o registro do servidor?'))return;try{await discardDietConflict(userId,op.operationId);setRetry(n=>n+1)}catch(e){setError(e.message)}}

 useEffect(()=>{if(!connected||busy||screen!=='home'||!operations.some(o=>o.state==='pending'))return;const timer=setTimeout(()=>setRetry(n=>n+1),20000);return()=>clearTimeout(timer)},[connected,busy,screen,operations]);
 const go=s=>{setScreen(s);setError('');setNotice('');setMealPicker(null);document.getElementById('app-viewport')?.scrollTo(0,0)};
 const extraBack=useRef(null);
 function back(){
  if(busy)return;
  if((screen==='consume'||screen==='recipe')&&extraBack.current?.())return;
  const parent={food:'foods',plan:'plans',recipe:'recipes'};
  if(screen!=='home'){go(parent[screen]||'home');return}
  if(section==='planning'){setSection('meals');return}
  onBack();
 }
 async function mutate(body,after,endpoint=''){if(lock.current||!connected)return false;lock.current=true;setBusy(true);setError('');const g=generation.current;try{const d=await request({body,endpoint});if(active.current&&g===generation.current){const next=endpoint?{...data,...d}:d;setData(projectDietCompletion(next,operations));if(offlineEnabled&&!endpoint)await cacheDietDay(userId,day,next).catch(()=>{});else if(offlineEnabled&&endpoint==='/extra'){try{const fresh=await request();await cacheDietDay(userId,day,fresh)}catch{}}after?.(d)}return true}catch(e){if(active.current)setError(e.message);return false}finally{lock.current=false;if(active.current)setBusy(false)}}
 async function importLegacy(e){e.preventDefault();if(lock.current||!importFile||!importConfirmed)return;lock.current=true;setBusy(true);setError('');try{if(importFile.size>1000000)throw Error('Arquivo muito grande.');let history;try{history=JSON.parse(await importFile.text())}catch{throw Error('Selecione um arquivo JSON válido.')}await request({body:{confirmed:true,history},endpoint:'/import'});setImportFile(null);setImportConfirmed(false);go('home');setSection('meals');setRetry(n=>n+1);setNotice('Minha Dieta importada para esta conta.')}catch(e){setError(e.message)}finally{lock.current=false;setBusy(false)}}
 function editTarget(){setExtra({effective_from:civilDate(),...Object.fromEntries(nutrientKeys.map(k=>[k,data.target?.[k]==null?'':String(data.target[k])]))});go('target')}
 function editRecipe(r){setExtra({id:r?.id||crypto.randomUUID(),name:r?.name||'',servings:String(r?.servings||1),duration_seconds:r?r.duration_seconds:0,instructions:r?.instructions||'',items:(r?.items||[]).map(i=>({key:crypto.randomUUID(),foodId:i.food_id,quantity:String(i.quantity),unit:i.unit}))});go('recipe')}
 function editConsumption(m=null,e=null){setSection('meals');setExtra({previousEntry:!!e,recipeEntry:e?.recipe_info||null,legacyEstimate:!!m && mealNutrients(m)!==m.items,id:e?.id||crypto.randomUUID(),mealId:m?.id||e?.meal_id||null,name:e?.name||m?.name||'',items:e?e.items.map(i=>({key:crypto.randomUUID(),foodId:i.food_id,quantity:String(i.quantity),unit:i.unit,previousPosition:i.position,snapshot:i})):m?m.items.map(i=>({key:crypto.randomUUID(),foodId:i.food_id,quantity:String(i.quantity),unit:i.unit,snapshotId:i.id,snapshot:i})):[]});go('consume')}
 const saveExtra=body=>mutate(body,()=>{go(body.action==='recipe'?'recipes':'home');setNotice(body.action==='target'?'Meta salva com vigência a partir de '+labelDate(body.effective_from)+'.':'Registro salvo.');},'/extra');
 function removeConsumption(e){if(confirm('Remover este registro de consumo? O plano permanecerá intacto.'))mutate({action:'removeConsumption',id:e.id,date:day},null,'/extra')}
 function editFood(f,name){setFood(f?inputFood(f):blankFood(name));go('food')}
 async function savePickerFood(body){
  let selected=null;
  await mutate(body,d=>{selected=d.foods.find(item=>item.id===d.selectedFoodId)||null});
  return selected;
 }
 const addCatalogFood=food=>savePickerFood({action:'catalogFood',id:food.reference.catalog_key,measure:'g'});
 const saveDraftFood=food=>savePickerFood({action:'food',food});
 function createPlan(){setPlan(blankPlan());go('plan')}
 async function editPlan(v){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{const d=await request({version:v.id});if(!d.editing)throw Error('Plano não encontrado.');const p=d.editing;setPlan({planId:p.plan_id,versionId:crypto.randomUUID(),name:p.name,effectiveFrom:addDays(civilDate(),1)>p.effective_from?addDays(civilDate(),1):addDays(p.effective_from,1),weekdays:p.weekdays,meals:p.meals.map(m=>({key:crypto.randomUUID(),name:m.name,schedule:m.schedule_type==='fixed'?{type:'fixed',time:m.meal_time}:m.routine_group_id?{type:m.schedule_type,routineGroupId:m.routine_group_id,offsetSeconds:m.offset_seconds}:m.training_id?{type:m.schedule_type,trainingId:m.training_id,offsetSeconds:m.offset_seconds}:{type:'flexible'},items:m.items.map(i=>({key:crypto.randomUUID(),foodId:i.food_id,quantity:String(i.quantity),unit:i.unit}))}))});go('plan')}catch(e){setError(e.message)}finally{lock.current=false;setBusy(false)}}
 const updateMeal=(index,patch)=>setPlan(p=>({...p,meals:p.meals.map((m,i)=>i===index?{...m,...patch}:m)}));
 const updateItem=(mi,ii,patch)=>setPlan(p=>({...p,meals:p.meals.map((m,i)=>i===mi?{...m,items:m.items.map((it,j)=>j===ii?{...it,...patch}:it)}:m)}));
 async function pickPlanItem(index,row,quantity,unit){
  let rows;
  try{
   if(row.recipe)rows=recipePortion(row.recipe,quantity);
   else {
    const selected=row.owned?row:await addCatalogFood(row);
    if(!selected)return;
    rows=[{foodId:selected.id,quantity,unit}];
   }
   const items=plan.meals[index].items;
   if(items.length+rows.length>40){setError('Máximo de 40 alimentos.');return}
   updateMeal(index,{items:[...items,...rows.map(item=>({...item,key:crypto.randomUUID(),quantity:String(item.quantity)}))]});
   setMealPicker(null);
  }catch(error){setError(error.message)}
 }
 function move(i,delta){setPlan(p=>{const a=[...p.meals];[a[i],a[i+delta]]=[a[i+delta],a[i]];return {...p,meals:a}})}
 function publish(e){e.preventDefault();if(!plan.weekdays.length||plan.meals.some(m=>!m.items.length)){setError('Selecione os dias e inclua alimentos em todas as refeições.');return}
 const meals=plan.meals.map(({name,schedule,items})=>({name,schedule,items:items.map(i=>({foodId:i.foodId,quantity:parseDecimal(i.quantity,{min:0.001}),unit:i.unit}))}));
 if(meals.some(m=>m.schedule.offsetSeconds>86400)){setError('O intervalo do treino deve ser de até 24:00:00.');return}
 if(meals.some(m=>m.items.some(i=>i.quantity===null))){setError('Confira as quantidades.');return}
 mutate({action:'publish',plan:{...plan,meals}},()=>{go('home');setNotice('Plano publicado. O histórico anterior foi preservado.');if(day<plan.effectiveFrom)setDay(plan.effectiveFrom)})
 }
 const current=data?.current,meals=sortDietMeals(current?.meals||[],day,routines,history,draft,clock||Date.now()),done=new Set(data?.logs.filter(l=>l.log_date===day&&l.completed).map(l=>l.meal_id)||[]),entries=data?.entries||[],custom=new Map(entries.filter(e=>e.meal_id).map(e=>[e.meal_id,e])),extras=entries.filter(e=>!e.meal_id),planned=totals(meals.flatMap(mealNutrients)),actual=totals(actualItems(meals,data?.logs||[],entries,day));
 const reference=k=>data?.target?.[k]!=null?{complete:true,value:data.target[k]}:current?planned[k]:null;
 const registered=meals.filter(m=>done.has(m.id)||custom.has(m.id)).length;
 const confirmableMeal=screen==='consume'&&connected&&day<=civilDate()&&!extra?.previousEntry?meals.find(m=>m.id===extra?.mealId&&!done.has(m.id)&&!operations.some(o=>o.mealId===m.id&&o.date===day)):null;
 const targetSet=nutrientKeys.some(k=>data?.target?.[k]!=null);
 const title={home:'Dieta',foods:'Alimentos',food:'Alimento',plans:'Planos alimentares',plan:'Editar plano',shopping:'Compras',prep:'Preparos',recipes:'Receitas',recipe:'Editar receita',target:'Metas nutricionais',consume:'Registrar consumo',import:'Importar Minha Dieta'}[screen];
 const kcalRef=reference('energy_kcal');
 const kcalPct=kcalRef?.complete&&kcalRef.value>0?Math.min(100,(actual.energy_kcal.value/kcalRef.value)*100):0;

 function toggleMeal(m){
  if(expanded===m.id){
   setExpanded(null);setMealDraft(null);setInlinePickerMealId(null);setInlineNewFood(null);
   return;
  }
  const e=custom.get(m.id),isChecked=!e&&done.has(m.id);
  setExpanded(m.id);setInlinePickerMealId(null);setInlineNewFood(null);setError('');
  setMealDraft({mealId:m.id,rows:buildMealChecklist(m,e,isChecked)});
 }

 async function saveMealChecklist(m,customEntry,wasCompleted){
  if(!mealDraft||mealDraft.mealId!==m.id||busy)return;
  const {checkedCount,invalidCount}=checklistTotals(mealDraft.rows,data.foods);
  if(invalidCount>0){setError('Confira as quantidades.');return}
  if(checkedCount===0){
   if(customEntry)await mutate({action:'removeConsumption',id:customEntry.id,date:day},()=>{setExpanded(null);setMealDraft(null)},'/extra');
   else if(wasCompleted)await mutate({action:'complete',mealId:m.id,date:day,completed:false},()=>{setExpanded(null);setMealDraft(null)});
   else{setExpanded(null);setMealDraft(null)}
   return;
  }
  if(!customEntry&&checklistMatchesPlanned(m,mealDraft.rows)){
   if(!wasCompleted)await mutate({action:'complete',mealId:m.id,date:day,completed:true},()=>{setExpanded(null);setMealDraft(null)});
   else{setExpanded(null);setMealDraft(null)}
   return;
  }
  let itemsPayload;
  try{itemsPayload=buildConsumeItems(mealDraft.rows)}catch(err){setError(err.message);return}
  await mutate({action:'consume',id:customEntry?.id||crypto.randomUUID(),mealId:m.id,date:day,name:customEntry?.name||m.name,items:itemsPayload},()=>{setExpanded(null);setMealDraft(null)},'/extra');
 }

 return <main className="destination-main diet-main">
 {screen!=='home'?<header className="destination-header"><button className="iconbutton" aria-label="Voltar" onClick={back} disabled={busy}><ArrowLeft size={23}/></button><h1>{title}</h1>{screen==='foods'&&<button className="iconbutton diet-plus" aria-label="Novo alimento" disabled={!connected||busy} onClick={()=>editFood(null)}><Plus/></button>}{screen==='plans'&&<button className="iconbutton diet-plus" aria-label="Novo plano" disabled={!connected||busy} onClick={createPlan}><Plus/></button>}</header>:
 <nav className="diet-top-tabs" aria-label="Áreas da dieta">
  <button type="button" aria-pressed={section==='meals'} disabled={busy} onClick={()=>{setSection('meals');setError('')}}>Refeições</button>
  <button type="button" aria-pressed={section==='planning'} disabled={busy||!connected} onClick={()=>{setSection('planning');setError('')}}>Planejamento</button>
 </nav>}
 {!connected&&!offlineEnabled?<div className="flat-empty"><p>Conecte-se à internet para acessar a dieta.</p><small>Ative o modo offline no Perfil para usar o diário neste aparelho.</small></div>:loading?<div aria-label="Carregando dieta" className="diet-skeleton"><div/><div/><div/></div>:!data?<div className="flat-empty"><p role="alert">{error||(!connected?'Este dia ainda não foi salvo neste aparelho.':'Não foi possível carregar a dieta.')}</p><button className="textbutton" onClick={()=>setRetry(x=>x+1)}>Tentar novamente</button>{!connected&&<><div className="line"><button className="iconbutton" aria-label="Dia anterior" onClick={()=>setDay(addDays(day,-1))}><ChevronLeft/></button><strong>{labelDate(day)}</strong><button className="iconbutton" aria-label="Próximo dia" onClick={()=>setDay(addDays(day,1))}><ChevronRight/></button></div><button className="textbutton" onClick={()=>setDay(civilDate())}>Hoje</button></>}</div>:<div key={screen+':'+section} className="diet-stage">
 {screen==='home'&&<>
 {!connected&&<p className="diet-sync-note" role="status">Offline · só a confirmação de refeições está disponível.</p>}
 {operations.length>0&&<div className="diet-sync-note" role="status">{operations.filter(o=>o.state==='pending').length} alteração(ões) pendente(s){connected&&<button className="textbutton" disabled={busy} onClick={()=>setRetry(n=>n+1)}>Sincronizar</button>}{operations.filter(o=>o.state==='blocked').map(o=><div key={o.operationId}><small>{o.reason}</small><button className="textbutton" disabled={!connected||busy} onClick={()=>discardConflict(o)}>Manter servidor</button></div>)}</div>}
 {section==='planning'?<div className="diet-planning">
  <button className="diet-planning-link" onClick={()=>go('plans')}>
   <BookOpen size={20}/><span><strong>Planos alimentares</strong>{current&&<small>{current.name}</small>}</span><ChevronRight size={18}/>
  </button>
  {[
   ['Alimentos',Apple,()=>go('foods')],
   ['Receitas',Utensils,()=>go('recipes')],
   ['Metas nutricionais',Target,editTarget],
   ['Compras',ShoppingBasket,()=>go('shopping')],
   ['Preparos',CookingPot,()=>go('prep')],
   ['Importar Minha Dieta',FileUp,()=>{setImportFile(null);setImportConfirmed(false);go('import')}]
  ].map(([label,Icon,open])=><button key={label} className="diet-planning-link" onClick={open}><Icon size={20}/><span>{label}</span><ChevronRight size={18}/></button>)}
 </div>:<>
 <div className="diet-date-bar">
  <button type="button" className="iconbutton" aria-label="Dia anterior" disabled={busy} onClick={()=>setDay(addDays(day,-1))}><ChevronLeft size={20}/></button>
  <div className="diet-date-center">
   <strong>{dayHeading(day)}</strong>
   {day!==civilDate()&&<button type="button" className="textbutton diet-today-btn" disabled={busy} onClick={()=>setDay(civilDate())}>Hoje</button>}
  </div>
  <button type="button" className="iconbutton" aria-label="Próximo dia" disabled={busy} onClick={()=>setDay(addDays(day,1))}><ChevronRight size={20}/></button>
 </div>

 {(current||entries.length>0||targetSet)&&<section className="diet-hero-flat" aria-label="Consumo do dia">
  <div className="diet-hero-kcal">
   <strong>{actual.energy_kcal.complete?num(actual.energy_kcal.value,0):actual.energy_kcal.value>0?'≥ '+num(actual.energy_kcal.value,0):'—'}</strong>
   <span>{kcalRef?.complete?'/ '+num(kcalRef.value,0)+' kcal':'kcal'}</span>
  </div>
  {kcalRef?.complete&&kcalRef.value>0&&<div className="diet-hero-track" role="progressbar" aria-label="Calorias do dia" aria-valuemin={0} aria-valuemax={Math.round(kcalRef.value)} aria-valuenow={Math.round(actual.energy_kcal.value)}><span style={{width:kcalPct.toFixed(1)+'%'}}/></div>}
  <p className="diet-hero-macros">
   {[['P','protein_g'],['C','carbs_g'],['G','fat_g']].map(([abbr,k],idx)=>{
    const ref=reference(k),val=actual[k];
    const aText=val?.complete?num(val.value,0):val?.value>0?'≥'+num(val.value,0):'0';
    const rText=ref?.complete?'/'+num(ref.value,0)+'g':'g';
    return <span key={k}>{idx>0&&' · '}{abbr} {aText}{rText}</span>;
   })}
  </p>
 </section>}

 {!current?<div className="diet-empty"><Utensils size={30}/><h2>Nenhum plano para este dia</h2><button className="primary wide" disabled={!connected} onClick={()=>{setSection('planning');go('plans')}}>Planos alimentares</button></div>:<>
 <div className="diet-section-flat"><span>Refeições · {registered}/{meals.length}</span><small>{current.name}</small></div>
 <div className="diet-meal-list">
  {meals.map(m=>{
   const e=custom.get(m.id),checked=!e&&done.has(m.id),isDone=!!e||checked,t=totals(e?.items||mealNutrients(m));
   const isOpen=expanded===m.id&&mealDraft?.mealId===m.id;
   const rowBusy=busy||operations.some(o=>o.mealId===m.id&&o.date===day);
   const canQuickCheck=!rowBusy&&day<=civilDate()&&(connected||(offlineEnabled&&!e));
   const canEditMeal=connected&&day<=civilDate();
   const live=isOpen?checklistTotals(mealDraft.rows,data.foods):null;
   const kcalText=t.energy_kcal.complete?num(t.energy_kcal.value,0)+' kcal':t.energy_kcal.value>0?'≥ '+num(t.energy_kcal.value,0)+' kcal':'—';
   return <article className={'diet-meal-flat'+(isDone?' is-recorded':'')+(isOpen?' is-open':'')} key={m.id}>
    <div className="diet-meal-line">
     <button type="button" className="diet-meal-trigger" aria-expanded={isOpen} onClick={()=>toggleMeal(m)}>
      <span className="diet-meal-time">{mealTimeTag(m)}</span>
      <span className="diet-meal-name">{m.name}</span>
      <span className="diet-meal-kcal">{kcalText}</span>
     </button>
     <button
      type="button"
      className={'diet-quick-check'+(isDone?' is-checked':'')}
      aria-label={(e?'Editar ':checked?'Desmarcar ':'Marcar ')+m.name}
      disabled={!canQuickCheck}
      onClick={()=>{if(e)toggleMeal(m);else confirmMeal(m,checked)}}
     >
      {isDone?<Check size={19} strokeWidth={2.3}/>:<span className="diet-check-ring" aria-hidden="true"/>}
     </button>
    </div>

    {isOpen&&<div className="diet-meal-editor">
     <div className="diet-exec-list">
      {mealDraft.rows.map(row=>{
       const rn=rowNutrients(row,data.foods);
       const qInvalid=parseDecimal(row.quantity,{min:0.001})===null;
       return <div className={'diet-exec-row'+(row.checked?' is-done':'')} key={row.key}>
        <div className="diet-exec-info">
         <strong>{row.foodName}</strong>
         <small>{rn?.energy_kcal!=null?num(rn.energy_kcal,0)+' kcal':'— kcal'}{rn?.protein_g!=null?' · '+num(rn.protein_g,1)+'g P':''}</small>
        </div>
        <input
         className="diet-qty-input"
         inputMode="decimal"
         aria-label={'Quantidade de '+row.foodName}
         aria-invalid={qInvalid||undefined}
         disabled={!canEditMeal||busy}
         value={row.quantity}
         onChange={ev=>{const val=ev.target.value;setMealDraft(cur=>cur?{...cur,rows:cur.rows.map(r=>r.key===row.key?{...r,quantity:val}:r)}:cur)}}
        />
        <span className="diet-qty-unit">{unitLabel[row.unit]||row.unit}</span>
        <button
         type="button"
         className={'row-check'+(row.checked?' is-checked':'')}
         aria-label={(row.checked?'Desmarcar ':'Marcar ')+row.foodName}
         aria-pressed={row.checked}
         disabled={!canEditMeal||busy}
         onClick={()=>setMealDraft(cur=>cur?{...cur,rows:cur.rows.map(r=>r.key===row.key?{...r,checked:!r.checked}:r)}:cur)}
        >
         <Check size={18}/>
        </button>
       </div>;
      })}
     </div>

     {canEditMeal&&(inlineNewFood?<DietFoodForm initial={inlineNewFood} busy={busy} onCancel={()=>setInlineNewFood(null)} onSave={async item=>{
      const saved=await saveDraftFood(item);
      if(!saved)return;
      setInlineNewFood(null);setInlinePickerMealId(null);
      const q=saved.measures?.serving?1:saved.basis_quantity,u=saved.measures?.serving?'serving':saved.basis_unit;
      setMealDraft(cur=>cur?{...cur,rows:[...cur.rows,{key:'n:'+crypto.randomUUID(),foodId:saved.id,foodName:saved.name,unit:u,quantity:String(q),checked:true}]}:cur);
     }}/>:inlinePickerMealId===m.id?<DietItemPicker foods={data.foods} catalog={data.catalog} recipes={data.recipes} busy={busy} onCreate={name=>setInlineNewFood(blankFood(name))} onClose={()=>setInlinePickerMealId(null)} onPick={async(picked,q,u)=>{
      if(picked.recipe){
       try{
        const rItems=recipePortion(picked.recipe,q),byId=new Map(data.foods.map(f=>[f.id,f]));
        const added=rItems.map(ri=>({key:'n:'+crypto.randomUUID(),foodId:ri.foodId,foodName:byId.get(ri.foodId)?.name||picked.recipe.name,unit:ri.unit,quantity:String(ri.quantity),checked:true}));
        setMealDraft(cur=>cur&&cur.rows.length+added.length<=40?{...cur,rows:[...cur.rows,...added]}:cur);
        setInlinePickerMealId(null);
       }catch(err){setError(err.message)}
       return;
      }
      const foodRow=picked.owned?picked:await addCatalogFood(picked);
      if(!foodRow)return;
      setMealDraft(cur=>cur&&cur.rows.length<40?{...cur,rows:[...cur.rows,{key:'n:'+crypto.randomUUID(),foodId:foodRow.id,foodName:foodRow.name,unit:u,quantity:String(q),checked:true}]}:cur);
      setInlinePickerMealId(null);
     }}/>:<button type="button" className="textbutton wide diet-add-food" disabled={busy||mealDraft.rows.length>=40} onClick={()=>setInlinePickerMealId(m.id)}><Plus size={18}/> Adicionar alimento</button>)}

     {canEditMeal&&live&&!inlinePickerMealId&&!inlineNewFood&&<div className="diet-meal-save-bar">
      <span className="diet-meal-live-total">
       <strong>{live.checkedCount?num(live.totals.energy_kcal.value,0)+' kcal':'Nenhum item'}</strong>
       {live.checkedCount>0&&live.totals.protein_g.complete&&<small> · {num(live.totals.protein_g.value,1)} g prot</small>}
      </span>
      <button type="button" className="primary diet-meal-save-btn" disabled={rowBusy||live.invalidCount>0} onClick={()=>saveMealChecklist(m,e,checked)}>
       {busy?'Salvando…':'Salvar'}
      </button>
     </div>}

     {!connected&&offlineEnabled&&day<=civilDate()&&!e&&<button type="button" className="textbutton wide" disabled={rowBusy} onClick={()=>confirmMeal(m,checked)}>{checked?'Desmarcar consumo':'Consumir como planejado'}</button>}
    </div>}
   </article>;
  })}
 </div>
 </>}

 {extras.length>0&&<>
  <div className="diet-section-flat"><span>Fora do plano</span></div>
  <div className="diet-meal-list">
   {extras.map(e=><article className="diet-meal-flat is-recorded" key={e.id}><div className="diet-meal-line"><button type="button" className="diet-meal-trigger" disabled={busy||!connected} onClick={()=>editConsumption(null,e)}><span className="diet-meal-time">Extra</span><span className="diet-meal-name">{e.name}</span><span className="diet-meal-kcal">{num(totals(e.items).energy_kcal.value,0)} kcal</span></button><button type="button" className="iconbutton" disabled={busy||!connected} aria-label={'Remover '+e.name} onClick={()=>removeConsumption(e)}><Trash2 size={17}/></button></div></article>)}
  </div>
 </>}

 {data.weight&&<button className="diet-plan-card diet-weight-context" onClick={onWeight} disabled={!connected||!onWeight}><div><small>Última pesagem</small><strong>{formatWeight(data.weight.grams)} kg</strong><small>{labelDate(data.weight.date)}</small></div><ChevronRight/></button>}
 </>}
 </>}
 {['shopping','prep'].includes(screen)&&<DietLogistics key={screen} mode={screen} userId={userId} initialDay={day} connected={connected}/>}
 {screen==='import'&&<form className="diet-form" onSubmit={importLegacy}><section className="diet-editor-card"><h2>Dieta V1 e V2</h2><p className="muted">Importe planos, compras, preparos e registros do arquivo exportado.</p><p className="muted">Disponível em contas sem dados de dieta.</p></section><label className="diet-field">Arquivo de histórico (.json)<input type="file" accept=".json,application/json" required disabled={busy} onChange={e=>setImportFile(e.target.files?.[0]||null)}/></label><label className="diet-checkbox"><input type="checkbox" required checked={importConfirmed} disabled={busy} onChange={e=>setImportConfirmed(e.target.checked)}/>Confirmo que este histórico pertence à minha conta.</label><button type="submit" className="primary wide" disabled={busy||!importFile||!importConfirmed}>{busy?'Importando…':'Importar Minha Dieta'}</button></form>}
 {screen==='recipes'&&<>{data.recipes.map(r=><div className="diet-list-row" key={r.id}><button className="diet-meal-detail" disabled={busy} onClick={()=>editRecipe(r)}><strong>{r.name}</strong><small>{r.servings} porções · {r.duration_seconds==null?'Duração não informada':formatDuration(r.duration_seconds)}</small></button><button className="iconbutton" disabled={busy} aria-label={'Arquivar '+r.name} onClick={()=>{if(confirm('Arquivar esta receita? O histórico será preservado.'))mutate({action:'archiveRecipe',id:r.id},null,'/extra')}}><Trash2 size={18}/></button></div>)}{!data.recipes.length&&<p className="muted">Nenhuma receita cadastrada.</p>}<button className="primary wide" disabled={busy} onClick={()=>editRecipe(null)}>Nova receita</button></>}
 {['recipe','target','consume'].includes(screen)&&extra&&<DietExtraForm key={screen+'-'+(extra.id||day)} mode={screen} initial={extra} foods={data.foods} catalog={data.catalog} recipes={data.recipes} backRef={extraBack} makeFood={blankFood} onCatalogFood={addCatalogFood} onNewFood={saveDraftFood} day={day} busy={busy} onSave={saveExtra} onCancel={back} onConfirmPlanned={confirmableMeal?()=>mutate({action:'complete',mealId:confirmableMeal.id,date:day,completed:true},()=>go('home')):undefined}/>}
 {screen==='foods'&&<DietItemPicker library foods={data.foods} catalog={data.catalog} busy={busy} onCreate={name=>editFood(null,name)} onEdit={editFood} onPick={async row=>{const selected=await addCatalogFood(row);if(selected)editFood(selected)}}/>}
 {screen==='food'&&food&&<DietFoodForm key={food.id} initial={food} busy={busy} onSave={async item=>{if(await saveDraftFood(item))go('foods')}} onCancel={back} onArchive={data.foods.some(item=>item.id===food.id&&!item.archived)?()=>{if(confirm('Arquivar este alimento?'))mutate({action:'archiveFood',id:food.id},()=>go('foods'))}:undefined}/>}
 {screen==='plans'&&<>{data.plans.map(p=><button className="diet-plan-card" key={p.plan_id} disabled={busy} onClick={()=>editPlan(p)}><div><strong>{p.name}</strong><small>Vigência: {labelDate(p.effective_from)} de {p.effective_from.slice(0,4)}</small></div><ChevronRight/></button>)}<button className="primary wide" disabled={busy} onClick={createPlan}>Novo plano alimentar</button>{!data.foods.some(f=>!f.archived)&&<button className="textbutton wide" onClick={()=>go('foods')}>Cadastrar alimentos primeiro</button>}</>}
 {screen==='plan'&&plan&&<form className="diet-form" onSubmit={publish}><label className="diet-field">Nome do plano<input required maxLength={150} value={plan.name} onChange={e=>setPlan(p=>({...p,name:e.target.value}))}/></label><DateField label="Vigência a partir de" value={plan.effectiveFrom} min={civilDate()} onChange={v=>setPlan(p=>({...p,effectiveFrom:v}))}/><WeekdayField value={plan.weekdays} onChange={v=>setPlan(p=>({...p,weekdays:v}))}/><small>A nova versão vale para os dias selecionados a partir da vigência.</small><h2>Refeições</h2>
 {plan.meals.map((m,i)=>{const refValue=m.schedule.routineGroupId?'group:'+m.schedule.routineGroupId:m.schedule.trainingId?'training:'+m.schedule.trainingId:'';return <section className="diet-editor-card" key={m.key}><div className="line"><strong>Refeição {i+1}</strong><div className="diet-inline"><button type="button" className="iconbutton" aria-label="Mover para cima" disabled={i===0} onClick={()=>move(i,-1)}><ArrowUp size={18}/></button><button type="button" className="iconbutton" aria-label="Mover para baixo" disabled={i===plan.meals.length-1} onClick={()=>move(i,1)}><ArrowDown size={18}/></button><button type="button" className="iconbutton" aria-label="Remover refeição" disabled={plan.meals.length===1} onClick={()=>setPlan(p=>({...p,meals:p.meals.filter((_,j)=>j!==i)}))}><Trash2 size={18}/></button></div></div><label className="diet-field">Nome<input required maxLength={150} value={m.name} onChange={e=>updateMeal(i,{name:e.target.value})}/></label><label className="diet-field">Tipo de horário<select value={m.schedule.type} onChange={e=>{const type=e.target.value;updateMeal(i,{schedule:type==='fixed'?{type,time:'07:00:00'}:type==='flexible'?{type}:groups.length?{type,routineGroupId:groups[0].id,offsetSeconds:0}:{type,trainingId:routines[0]?.id||'',offsetSeconds:0}})}}><option value="fixed">Horário fixo</option><option value="flexible">Sem horário definido</option><option value="before_workout" disabled={!routines.length&&!groups.length}>Antes do treino</option><option value="after_workout" disabled={!routines.length&&!groups.length}>Após o treino</option></select></label>{m.schedule.type==='fixed'&&<TimeField label="Horário" value={m.schedule.time} onChange={v=>updateMeal(i,{schedule:{type:'fixed',time:v}})}/>} {['before_workout','after_workout'].includes(m.schedule.type)&&<><label className="diet-field">Rotina ou treino de referência<select required value={refValue} onChange={e=>{const val=e.target.value;if(val.startsWith('group:'))updateMeal(i,{schedule:{type:m.schedule.type,routineGroupId:val.slice(6),offsetSeconds:m.schedule.offsetSeconds}});else if(val.startsWith('training:'))updateMeal(i,{schedule:{type:m.schedule.type,trainingId:val.slice(9),offsetSeconds:m.schedule.offsetSeconds}});else updateMeal(i,{schedule:{type:m.schedule.type,offsetSeconds:m.schedule.offsetSeconds}})}}><option value="">Selecione</option>{m.schedule.routineGroupId&&!groups.some(g=>g.id===m.schedule.routineGroupId)&&<option value={'group:'+m.schedule.routineGroupId} disabled>Rotina indisponível</option>}{m.schedule.trainingId&&!routines.some(r=>r.id===m.schedule.trainingId)&&<option value={'training:'+m.schedule.trainingId} disabled>Treino indisponível</option>}{groups.length>0&&<optgroup label="Rotinas (ciclo ou grupo)">{groups.map(g=><option key={g.id} value={'group:'+g.id}>{g.payload.name}{g.payload.schedule?.time?' · '+g.payload.schedule.time:''}</option>)}</optgroup>}{routines.length>0&&<optgroup label="Treinos específicos">{routines.map(r=><option key={r.id} value={'training:'+r.id}>{r.payload.name} · {r.groupSchedule?.time||r.payload.time}</option>)}</optgroup>}</select></label><DurationField label="Intervalo em relação ao treino" value={m.schedule.offsetSeconds} onChange={v=>updateMeal(i,{schedule:{...m.schedule,offsetSeconds:v}})}/><small>Intervalo máximo: 24:00:00.</small><small>O horário acompanha o treino ou ciclo vinculado.</small></>}
 {m.items.map((it,j)=>{const f=data.foods.find(f=>f.id===it.foodId),opts=unitsFor(f);let nutrition=null;try{nutrition=portionNutrients(f,parseDecimal(it.quantity,{min:0.001}),it.unit)}catch{}return <div className="diet-item-edit" key={it.key}><div className="line"><label className="diet-field diet-grow">Alimento<select required value={it.foodId} onChange={e=>{const n=data.foods.find(f=>f.id===e.target.value);updateItem(i,j,{foodId:n.id,quantity:String(n.basis_quantity),unit:n.basis_unit})}}>{data.foods.filter(f=>!f.archived||f.id===it.foodId).map(f=><option key={f.id} value={f.id} disabled={f.archived}>{f.name}{f.archived?' (arquivado)':''}</option>)}</select></label><button type="button" className="iconbutton" aria-label="Remover alimento" onClick={()=>updateMeal(i,{items:m.items.filter((_,k)=>k!==j)})}><Trash2 size={18}/></button></div><div className="diet-two"><NumberField label="Quantidade" required min={0.001} value={it.quantity} onChange={v=>updateItem(i,j,{quantity:v})}/><UnitField value={it.unit} options={opts} onChange={v=>updateItem(i,j,{unit:v})}/></div>{nutrition&&<small>{nutrition.energy_kcal==null?'Energia desconhecida':num(nutrition.energy_kcal)+' kcal'} · {nutrition.protein_g==null?'Proteína desconhecida':num(nutrition.protein_g)+' g proteína'}</small>}</div>})}
 {mealPicker===i?<DietItemPicker foods={data.foods} catalog={data.catalog} recipes={data.recipes} busy={busy} onPick={(row,quantity,unit)=>pickPlanItem(i,row,quantity,unit)} onClose={()=>setMealPicker(null)}/>:<button type="button" className="textbutton wide" disabled={m.items.length>=40} onClick={()=>setMealPicker(i)}>Adicionar alimento ou receita</button>}</section>})}
 <button type="button" className="textbutton wide" disabled={plan.meals.length>=20} onClick={()=>setPlan(p=>({...p,meals:[...p.meals,blankMeal()]}))}>+ Nova refeição</button><button type="submit" className="primary wide" disabled={busy}>{busy?'Publicando…':'Publicar plano'}</button></form>}
 {error&&<p className="error" role="alert">{error}</p>}{notice&&<p role="status" className="muted">{notice}</p>}
 </div>}{screen==='home'&&section==='meals'&&connected&&data&&day<=civilDate()&&<div className="diet-register-bar"><button type="button" className="primary wide diet-register-cta" disabled={busy} onClick={()=>editConsumption()}><Plus size={19}/> Registrar</button></div>}</main>
}
