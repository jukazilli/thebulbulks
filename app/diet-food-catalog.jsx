'use client';
import {useState} from 'react';
import {ChevronDown,ChevronRight,Search} from 'lucide-react';
import {catalogFood,catalogMeasures,foodCatalog,searchFoodCatalog} from '../lib/diet-food-catalog.mjs';
import {numberLabel} from '../lib/diet-model.mjs';

const categories=[...new Set(foodCatalog.map(food=>food.category))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
const measures={g:'Em gramas',unit:'Por unidade',serving:'Por porção'};
const reference={g:'Base de 100 g',unit:'1 unidade = 50 g',serving:'1 porção = 100 g'};
const pageSize=24;

export default function DietFoodCatalog({foods,busy,onAdd}){
 const [query,setQuery]=useState(''),[category,setCategory]=useState(''),[limit,setLimit]=useState(pageSize),[open,setOpen]=useState(null);
 const results=searchFoodCatalog(query,category);
 const saved=new Set(foods.filter(food=>!food.archived).map(food=>food.id));
 function resetResults(){setLimit(pageSize);setOpen(null)}
 return <section aria-label="Catálogo de alimentos">
  <div className="diet-catalog-filter">
   <label className="diet-search"><Search size={18} aria-hidden="true"/><input type="search" aria-label="Buscar no catálogo" placeholder="Buscar alimento" value={query} onChange={e=>{setQuery(e.target.value);resetResults()}}/></label>
   <select aria-label="Categoria" value={category} onChange={e=>{setCategory(e.target.value);resetResults()}}><option value="">Todas as categorias</option>{categories.map(item=><option key={item}>{item}</option>)}</select>
  </div>
  <small>{results.length} {results.length===1?'alimento':'alimentos'} · valores por 100 g</small>
  {results.slice(0,limit).map(food=><article className="diet-catalog-row" key={food.id}>
   <button type="button" className="diet-meal-detail" aria-expanded={open===food.id} onClick={()=>setOpen(open===food.id?null:food.id)}>
    <strong>{food.name}</strong>
    <small>{numberLabel(food.energy_kcal,0)} kcal · {numberLabel(food.protein_g)} P · {numberLabel(food.carbs_g)} C · {numberLabel(food.fat_g)} G</small>
    {open===food.id?<ChevronDown size={17} aria-hidden="true"/>:<ChevronRight size={17} aria-hidden="true"/>}
   </button>
   {open===food.id&&<div className="diet-catalog-measures">
    {catalogMeasures(food.id).map(measure=>{
     const item=catalogFood(food.id,measure),added=saved.has(item.id);
     return <button key={measure} type="button" className="textbutton" disabled={busy||added} aria-label={(added?'Adicionado: ':'Adicionar ')+food.name+' '+measures[measure].toLowerCase()} onClick={()=>onAdd(food.id,measure)}>
      <span>{measures[measure]}<small>{reference[measure]}</small></span><small>{added?'Adicionado':'Adicionar'}</small>
     </button>;
    })}
   </div>}
  </article>)}
  {results.length>limit&&<button type="button" className="textbutton wide" onClick={()=>setLimit(current=>current+pageSize)}>Mostrar mais</button>}
  <p className="muted diet-catalog-source"><a href="https://github.com/brolesi/taco" target="_blank" rel="noreferrer">TACO · NEPA/Unicamp</a> · <a href="https://www.tbca.net.br/" target="_blank" rel="noreferrer">TBCA · USP</a></p>
 </section>;
}
