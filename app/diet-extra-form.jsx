'use client';
import {useEffect,useState} from 'react';
import {Trash2} from 'lucide-react';
import DietFoodForm from './diet-food-form';
import DietItemPicker from './diet-item-picker';
import {NumberField,DateField,DurationField,UnitField} from './diet-fields';
import {civilDate,parseDecimal,portionNutrients,totals,nutrientKeys,numberLabel,unitLabel,foodUnits,foodDefaultQuantity} from '../lib/diet-model.mjs';
import {recipePortion,scaleSnapshot,matchRecipePortion} from '../lib/diet-consumption.mjs';
const names={energy_kcal:'Calorias',protein_g:'Proteínas',carbs_g:'Carboidratos',fat_g:'Gorduras'};
const unitsFor=foodUnits;
const draftItem=i=>({...i,key:crypto.randomUUID(),quantity:String(i.quantity)});
const amount=v=>{const q=parseDecimal(v,{min:0.001});if(q===null)throw Error('Confira as quantidades.');return q};
const metric=(v,k)=>v.complete?numberLabel(v.value,2)+(k==='energy_kcal'?' kcal':' g'):v.value>0?'≥ '+numberLabel(v.value,2)+(k==='energy_kcal'?' kcal':' g'):'—';
export default function DietExtraForm({mode,initial,foods,catalog,recipes,backRef,makeFood,onCatalogFood,onNewFood,day,busy,onSave,onCancel,onConfirmPlanned}){
 const [draft,setDraft]=useState(()=>initial),[error,setError]=useState(''),[picking,setPicking]=useState(false),[newFood,setNewFood]=useState(null);
 const itemCount=draft.items?.length??0;
 useEffect(()=>{
  if(!backRef||mode==='target')return;
  backRef.current=()=>{
   if(newFood){setNewFood(null);return true}
   if(picking&&(itemCount||mode==='recipe')){setPicking(false);return true}
   return false;
  };
  return ()=>{backRef.current=null};
 },[backRef,itemCount,mode,newFood,picking]);
 const [matchedRecipe,setMatchedRecipe]=useState(()=>mode==='consume'?(initial.recipeEntry?{recipe:{id:initial.recipeEntry.id,name:initial.recipeEntry.name},servings:initial.recipeEntry.servings,frozen:true}:matchRecipePortion(recipes,initial.items)):null);
 const [recipeServings,setRecipeServings]=useState(()=>matchedRecipe?String(matchedRecipe.servings):'');
 const validRecipeServing=!matchedRecipe||parseDecimal(recipeServings,{min:0.001,max:1000})!==null;
 function changeRecipeServings(value){
  setRecipeServings(value);
  setError('');
  const servings=parseDecimal(value,{min:0.001,max:1000});
  if(servings===null)return;
  try {
   if(matchedRecipe.frozen){
    const quantities=initial.items.map(item=>Math.round(Number(item.quantity)*servings/initial.recipeEntry.servings*1000)/1000);
    if(quantities.some(q=>q<=0))throw Error('Porção abaixo da precisão disponível.');
    setDraft(current=>({...current,items:current.items.map((item,index)=>({...item,quantity:String(quantities[index])}))}));
    return;
   }
   const scaled=recipePortion(matchedRecipe.recipe,servings);
   setDraft(current=>({...current,items:current.items.map((item,index)=>{
    const next=matchedRecipe.chosen?scaled[index]:scaled.find(row=>row.foodId===item.foodId&&row.unit===item.unit);
    return {...item,quantity:String(next.quantity)};
   })}));
  } catch(e){setError(e.message)}
 }
 const change=(k,v)=>setDraft(d=>({...d,[k]:v}));
 const patch=(key,fields)=>setDraft(d=>({...d,items:d.items.map(i=>i.key===key?{...i,...fields}:i)}));
 function appendRows(rows,label){
  if(rows.length+draft.items.length>40){setError('Máximo de 40 alimentos.');return false}
  setDraft(current=>({...current,name:current.name||label,items:[...current.items,...rows.map(draftItem)]}));
  setError('');
  setPicking(false);
  return true;
 }
 async function pick(row,quantity,unit){
  if(row.recipe){
   try{
    if(appendRows(recipePortion(row.recipe,quantity),row.recipe.name)&&!draft.items.length){
     setMatchedRecipe({recipe:row.recipe,servings:quantity,chosen:true});
     setRecipeServings(String(quantity));
    }
   }catch(e){setError(e.message)}
   return;
  }
  const food=row.owned?row:await onCatalogFood(row);
  if(food)appendRows([{foodId:food.id,quantity,unit}],row.displayName);
 }
 const payloadItems=()=>draft.items.map(({foodId,quantity,unit,snapshotId,previousPosition})=>({foodId,quantity:amount(quantity),unit,...(snapshotId?{snapshotId}:{}),...(previousPosition!==undefined?{previousPosition}:{})}));
 function submit(e){e.preventDefault();setError('');try{
  if(mode==='target'){const values=Object.fromEntries(nutrientKeys.map(k=>[k,draft[k]===''?null:amount(draft[k])]));onSave({action:'target',effective_from:draft.effective_from,...values});return}
  if(matchedRecipe&&(!validRecipeServing||error))throw Error('Confira a quantidade de porções.');
  if(!draft.items.length)throw Error('Inclua pelo menos um alimento.');
  const items=payloadItems();
  if(mode==='recipe'){const servings=parseDecimal(draft.servings,{min:1,max:1000,scale:0});if(servings===null)throw Error('Informe um número inteiro de porções.');onSave({action:'recipe',id:draft.id,name:draft.name,servings,duration_seconds:draft.duration_seconds,instructions:draft.instructions,items});return}
  onSave({action:'consume',id:draft.id,mealId:draft.mealId,date:day,name:draft.name||'Consumo avulso',items,...(matchedRecipe?.chosen||matchedRecipe?.frozen?{recipe:{id:matchedRecipe.recipe.id,servings:parseDecimal(recipeServings,{min:0.001,max:1000})}}:{})});
 }catch(e){setError(e.message)}}
 let summary=null;
 if(mode!=='target'&&draft.items.length){try{const items=draft.items.map(i=>i.snapshot?scaleSnapshot(i.snapshot,amount(i.quantity)):portionNutrients(foods.find(f=>f.id===i.foodId),amount(i.quantity),i.unit));summary=totals(items)}catch{}}
 if(newFood)return <DietFoodForm initial={newFood} busy={busy} onCancel={()=>setNewFood(null)} onSave={async food=>{
  const saved=await onNewFood(food);
  if(!saved)return;
  setNewFood(null);
  if(saved.measures?.serving)appendRows([{foodId:saved.id,quantity:1,unit:'serving'}],saved.name);
  else appendRows([{foodId:saved.id,quantity:saved.basis_quantity,unit:saved.basis_unit}],saved.name);
 }}/>;
 if(mode!=='target'&&(picking||(!draft.items.length&&mode==='consume'&&!draft.previousEntry&&!draft.mealId)))return <>
  <DietItemPicker foods={foods} catalog={catalog} recipes={mode==='consume'?recipes:[]} busy={busy} onPick={pick} onCreate={name=>setNewFood(makeFood(name))} onClose={()=>{if(draft.items.length||mode==='recipe')setPicking(false);else onCancel()}}/>
  {error&&<p className="error" role="alert">{error}</p>}
 </>;
 return <form className="diet-form" onSubmit={submit}>
 {onConfirmPlanned&&<button type="button" className="primary wide" disabled={busy} onClick={onConfirmPlanned}>Consumir como planejado</button>}
 {mode==='target'?<><DateField label="Vigência a partir de" value={draft.effective_from} min={civilDate()} onChange={v=>change('effective_from',v)}/><p className="muted">Campos em branco usam a referência do plano.</p><div className="diet-two">{nutrientKeys.map(k=><NumberField key={k} label={names[k]} min={0.001} value={draft[k]} onChange={v=>change(k,v)}/>)}</div></>:<>
 {mode==='recipe'&&<label className="diet-field">Nome<input required maxLength={150} value={draft.name} onChange={e=>change('name',e.target.value)}/></label>}
 {mode==='recipe'?<><NumberField label="Porções que a receita rende" value={draft.servings} min={1} max={1000} scale={0} required onChange={v=>change('servings',v)}/><label className="diet-checkbox"><input type="checkbox" checked={draft.duration_seconds!=null} onChange={e=>change('duration_seconds',e.target.checked?0:null)}/>Informar tempo de preparo</label>{draft.duration_seconds!=null&&<DurationField label="Tempo de preparo" value={draft.duration_seconds} onChange={v=>change('duration_seconds',v)}/>}</>:<p className="muted">Registro de {new Date(day+'T12:00:00Z').toLocaleDateString('pt-BR',{timeZone:'UTC'})}</p>}
 {mode==='consume'&&draft.legacyEstimate&&<small>Para calcular esta porção, adicione alimentos com composição cadastrada.</small>}
 {matchedRecipe?<section className="diet-ingredient-row">
  <h2>{matchedRecipe.recipe.name}</h2>
  <NumberField label="Porções consumidas" value={recipeServings} min={0.001} max={1000} required onChange={changeRecipeServings}/>
  <button className="textbutton" type="button" onClick={()=>{setMatchedRecipe(null);setError('')}}>Ajustar ingredientes</button>
  <button className="textbutton" type="button" onClick={()=>{setMatchedRecipe(null);setPicking(true)}}>Adicionar outro item</button>
 </section>:<>
 <h2>{mode==='recipe'?'Ingredientes da receita':'Alimentos consumidos'}</h2>
 {draft.items.map(i=>{const f=foods.find(f=>f.id===i.foodId),frozen=!!i.snapshot;return <section className="diet-ingredient-row" key={i.key}><div className="line">{frozen?<strong className="diet-grow">{i.snapshot.food_name}</strong>:<label className="diet-field diet-grow">Alimento<select required value={i.foodId} onChange={e=>{const n=foods.find(f=>f.id===e.target.value);patch(i.key,{foodId:n.id,unit:n.basis_unit,quantity:String(n.basis_quantity)})}}>{foods.filter(f=>!f.archived||f.id===i.foodId).map(f=><option key={f.id} value={f.id} disabled={f.archived}>{f.name}{f.archived?' (arquivado)':''}</option>)}</select></label>}<button type="button" className="iconbutton" aria-label="Remover ingrediente" onClick={()=>change('items',draft.items.filter(x=>x.key!==i.key))}><Trash2 size={18}/></button></div><div className="diet-two"><NumberField label="Quantidade" value={i.quantity} min={0.001} required onChange={v=>patch(i.key,{quantity:v})}/><UnitField value={i.unit} options={frozen?[i.unit]:unitsFor(f)} onChange={v=>patch(i.key,{unit:v,quantity:String(foodDefaultQuantity(f,v))})}/></div></section>})}
 <button type="button" className="textbutton wide" disabled={draft.items.length>=40} onClick={()=>setPicking(true)}>{mode==='consume'?'Adicionar alimento ou receita':'Adicionar alimento'}</button>
 </>}
 {summary&&validRecipeServing&&(!matchedRecipe||!error)&&<div className="diet-summary" role="group" aria-label="Resumo nutricional">{nutrientKeys.map(k=><article className="diet-metric" key={k}><small>{names[k]}</small><strong>{metric(summary[k],k)}</strong>{mode==='recipe'&&summary[k].complete&&Number(draft.servings)>0&&<small>{numberLabel(summary[k].value/Number(draft.servings),2)} por porção</small>}</article>)}</div>}
 {mode==='recipe'&&<label className="diet-field">Modo de preparo<textarea maxLength={5000} rows={5} value={draft.instructions} onChange={e=>change('instructions',e.target.value)}/></label>}
 </>}
 {error&&<p className="error" role="alert">{error}</p>}<button type="submit" className="primary wide" disabled={busy||!validRecipeServing||!!(matchedRecipe&&error)}>{busy?'Salvando…':mode==='consume'?'Salvar consumo':'Salvar'}</button><button type="button" className="textbutton wide" disabled={busy} onClick={onCancel}>Cancelar</button>
 </form>
}
