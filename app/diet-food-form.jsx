'use client';
import {useState} from 'react';
import {nutrientKeys,parseDecimal} from '../lib/diet-model.mjs';
import {NumberField,UnitField} from './diet-fields';

const labels={energy_kcal:'Calorias (kcal)',protein_g:'Proteínas (g)',carbs_g:'Carboidratos (g)',fat_g:'Gorduras (g)'};
export default function DietFoodForm({initial,busy,onSave,onCancel,onArchive}){
 const [food,setFood]=useState(initial);
 const [error,setError]=useState('');
 const set=(key,value)=>setFood(current=>({...current,[key]:value}));
 async function save(event){
  event.preventDefault();
  setError('');
  const quantity=parseDecimal(food.basis_quantity,{min:0.001});
  const nutrients=Object.fromEntries(nutrientKeys.map(key=>[key,food[key]===''?null:parseDecimal(food[key])]));
  if(quantity===null||nutrientKeys.some(key=>food[key]!==''&&nutrients[key]===null)){setError('Confira os valores numéricos.');return}
  const {id,name,preparation,basis_unit,source}=food;
  const original=initial.basis_unit===basis_unit?initial.measures:undefined;
  const measures={...original};
  if(basis_unit==='g'&&food.useServing)measures.serving=quantity;
  if(basis_unit==='g'&&!food.useServing&&initial.measures?.serving===Number(initial.basis_quantity))delete measures.serving;
  await onSave({id,name,preparation,basis_unit,source,basis_quantity:quantity,measures,...nutrients});
 }
 return <form className="diet-form" onSubmit={save}>
  <label className="diet-field">Nome<input required maxLength={150} value={food.name} onChange={e=>set('name',e.target.value)}/></label>
  <label className="diet-field">Preparo<select value={food.preparation} onChange={e=>set('preparation',e.target.value)}><option value="raw">Cru</option><option value="prepared">Preparado</option><option value="packaged">Industrializado</option></select></label>
  <h2>Porção do rótulo ou da tabela</h2>
  <div className="diet-two"><NumberField label="Quantidade de referência" min={0.001} required value={food.basis_quantity} onChange={value=>set('basis_quantity',value)}/><UnitField value={food.basis_unit} options={['g','ml','unit','serving']} onChange={value=>set('basis_unit',value)}/></div>
  {food.basis_unit==='g'&&<label className="diet-checkbox"><input type="checkbox" checked={food.useServing??false} onChange={e=>set('useServing',e.target.checked)}/>Usar {food.basis_quantity||'essa quantidade'} g como 1 porção</label>}
  <h2>Valores da porção de referência</h2>
  <div className="diet-two">{nutrientKeys.map(key=><NumberField key={key} label={labels[key]} value={food[key]} onChange={value=>set(key,value)}/>)}</div>
  <label className="diet-field">Fonte (opcional)<input maxLength={200} value={food.source} onChange={e=>set('source',e.target.value)} placeholder="Rótulo ou tabela nutricional"/></label>
  {error&&<p className="error" role="alert">{error}</p>}
  <button className="primary wide" disabled={busy} type="submit">Salvar alimento</button>
  {onCancel&&<button className="textbutton wide" disabled={busy} type="button" onClick={onCancel}>Cancelar</button>}
  {onArchive&&<button className="textbutton wide" disabled={busy} type="button" onClick={onArchive}>Arquivar alimento</button>}
 </form>;
}
