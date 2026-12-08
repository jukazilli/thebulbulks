'use client';
import {useId} from 'react';
import {units,unitLabel,parseDecimal} from '../lib/diet-model.mjs';
export function NumberField({label,value,onChange,min=0,max=100000,scale=3,required=false,disabled=false}){
 const id=useId(),step=10**(-scale);
 const invalid=value!==''&&parseDecimal(value,{min,max,scale})===null;
 return <label className="diet-field" htmlFor={id}>{label}<input id={id} type="number" inputMode={scale?'decimal':'numeric'} step={step} min={min} max={max} value={value} onChange={e=>onChange(e.target.value)} required={required} disabled={disabled} aria-invalid={invalid}/>{invalid&&<small>Informe um número válido.</small>}</label>
}
export function DateField({label,value,onChange,min,max,required=true}){return <label className="diet-field">{label}<input type="date" value={value} min={min} max={max} required={required} onChange={e=>onChange(e.target.value)}/></label>}
export function TimeField({label,value,onChange}){return <label className="diet-field">{label}<input type="time" step="1" value={value} required onChange={e=>onChange(e.target.value.length===5?e.target.value+':00':e.target.value)}/></label>}
export function UnitField({value,onChange,options=units,label='Unidade'}){return <label className="diet-field">{label}<select value={value} onChange={e=>onChange(e.target.value)}>{options.map(u=><option key={u} value={u}>{unitLabel[u]}</option>)}</select></label>}
export function WeekdayField({value,onChange}){return <fieldset className="diet-fieldset"><legend>Dias da semana</legend><div className="diet-weekdays">{['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'].map((d,i)=><button type="button" key={d} aria-pressed={value.includes(i+1)} onClick={()=>onChange(value.includes(i+1)?value.filter(x=>x!==i+1):[...value,i+1].sort((a,b)=>a-b))}>{d}</button>)}</div></fieldset>}
