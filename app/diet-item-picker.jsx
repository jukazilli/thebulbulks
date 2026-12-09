'use client';
import {useState} from 'react';
import {Search,ChevronRight,Plus} from 'lucide-react';
import {foodUnits,foodDefaultQuantity,numberLabel,unitLabel,portionNutrients,parseDecimal,totals} from '../lib/diet-model.mjs';
import {recipePortion} from '../lib/diet-consumption.mjs';
import {NumberField,UnitField} from './diet-fields';

const normalized=value=>(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export function unifiedFoods(foods,catalog){
 const active=foods.filter(food=>!food.archived);
 const byKey=new Map(active.filter(food=>food.catalog_key!=null).map(food=>[food.catalog_key,food]));
 const byName=new Map(active.map(food=>[normalized(food.name)+':'+food.preparation,food]));
 const seen=new Set();
 const rows=catalog.map(reference=>{
  const owned=byKey.get(reference.catalog_key)||byName.get(normalized(reference.name)+':'+reference.preparation);
  if(owned)seen.add(owned.id);
  return {...(owned||reference),displayName:reference.name,reference,owned:!!owned};
 });
 return [...active.filter(food=>!seen.has(food.id)).map(food=>({...food,displayName:food.name,owned:true})),...rows];
}

function Nutrition({value,unknown='Macros indisponíveis'}){
 if(!value)return <small>{unknown}</small>;
 const values=[['energy_kcal','kcal'],['protein_g','g proteína'],['carbs_g','g carboidratos'],['fat_g','g gorduras']];
 return <small>{values.map(([k,label])=>value[k]==null?'— '+label:numberLabel(value[k],1)+' '+label).join(' · ')}</small>;
}

export default function DietItemPicker({foods,catalog=[],recipes=[],busy,onPick,onCreate,onClose,library=false,onEdit}){
 const [query,setQuery]=useState(''),[selected,setSelected]=useState(null),[amount,setAmount]=useState(''),[unit,setUnit]=useState('g'),[limit,setLimit]=useState(24);
 const words=normalized(query).split(' ').filter(Boolean);
 const matches=value=>words.every(word=>normalized(value).includes(word));
 const foodRows=unifiedFoods(foods,catalog).filter(food=>matches(food.displayName+' '+food.name));
 const byId=new Map(foods.filter(food=>!food.archived).map(food=>[food.id,food]));
 const recipeRows=recipes.filter(recipe=>matches(recipe.name)&&recipe.items.every(item=>byId.has(item.food_id)));
 const results=[...recipeRows.map(recipe=>({recipe,displayName:recipe.name})),...foodRows];
 function choose(row){
  if(library&&row.owned){onEdit(row);return}
  setSelected(row);
  setAmount(String(row.recipe?1:row.basis_quantity));
  setUnit(row.recipe?'serving':row.basis_unit);
 }
 const n=parseDecimal(amount,{min:0.001});
 const availableUnits=selected&&!selected.recipe?foodUnits(selected):[];
 let preview=null;
 if(selected&&n!=null){
  try{
   if(selected.recipe){
    const rows=recipePortion(selected.recipe,n);
    const total=totals(rows.map(item=>portionNutrients(byId.get(item.foodId),item.quantity,item.unit)));
    preview=Object.fromEntries(Object.entries(total).map(([key,value])=>[key,value.complete?value.value:null]));
   }else preview=portionNutrients(selected,n,unit);
  }catch{}
 }
 return <section className="diet-picker" aria-label={library?'Alimentos':'Adicionar alimento ou receita'}>
  {selected?<div className="diet-form">
   <div className="line"><strong>{selected.displayName}</strong><button type="button" className="textbutton" onClick={()=>setSelected(null)}>Voltar à busca</button></div>
   {!library&&<div className="diet-two"><NumberField label={selected.recipe?'Porções':'Quantidade'} value={amount} min={0.001} onChange={setAmount}/>{!selected.recipe&&<UnitField value={unit} options={availableUnits} onChange={value=>{setUnit(value);setAmount(String(foodDefaultQuantity(selected,value)))}}/>}</div>}
   {selected.measures?.serving&&unit==='serving'&&<small>1 porção = {selected.measures.serving} {unitLabel[selected.basis_unit]}</small>}
   {selected.measures?.unit&&unit==='unit'&&<small>1 unidade = {selected.measures.unit} {unitLabel[selected.basis_unit]}</small>}
   <Nutrition value={preview}/>
   <button className="primary wide" type="button" disabled={busy||(!library&&!preview)} onClick={()=>onPick(selected,n,unit)}>{library?'Adicionar aos meus alimentos':'Adicionar'}</button>
  </div>:<>
   <label className="diet-search"><Search size={18} aria-hidden="true"/><input type="search" aria-label={library?'Buscar alimento':'Buscar alimento ou receita'} placeholder={library?'Buscar alimento':'Buscar alimento ou receita'} value={query} onChange={e=>{setQuery(e.target.value);setLimit(24)}}/></label>
   {results.slice(0,limit).map(row=><button key={row.recipe?'recipe-'+row.recipe.id:row.id} type="button" className="diet-planning-link" onClick={()=>choose(row)} disabled={busy}><span>{row.displayName}<small>{row.recipe?'Receita':(row.energy_kcal==null?'Energia indisponível':numberLabel(row.energy_kcal,1)+' kcal / '+row.basis_quantity+' '+unitLabel[row.basis_unit])}</small></span><ChevronRight size={17}/></button>)}
   {results.length>limit&&<button type="button" className="textbutton wide" onClick={()=>setLimit(value=>value+24)}>Mostrar mais</button>}
   {!results.length&&<p className="muted">Nenhum resultado.</p>}
   {onCreate&&query.trim()&&!results.length&&<button className="textbutton wide" type="button" disabled={busy} onClick={()=>onCreate(query.trim())}><Plus size={17}/>{query.trim()?'Cadastrar “'+query.trim()+'”':'Novo alimento'}</button>}
  </>}
  {onClose&&<button className="textbutton wide" type="button" onClick={onClose}>Cancelar seleção</button>}
 </section>;
}
