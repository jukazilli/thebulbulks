'use client';
import {CalendarDays,Clock} from 'lucide-react';
import {formatDateBR} from '../lib/agenda.mjs';

// Keep a real native picker for iOS/Android and keyboard/assistive technology.
// The visible value is independent of the OS date/time display format.
export default function DateTimeField({type,value,onChange,required=false,disabled=false,min}){
 const isDate=type==='date',Icon=isDate?CalendarDays:Clock;
 const display=isDate?formatDateBR(value):value;
 return <span className="picker-field" data-disabled={disabled||undefined}>
  <span className="picker-value" aria-hidden="true">{display||(isDate?'DD/MM/AAAA':'HH:MM')}</span>
  <Icon className="picker-icon" size={17} strokeWidth={1.8} aria-hidden="true"/>
  <input className="picker-native" type={type} value={value||''} required={required} disabled={disabled} min={min} onChange={e=>onChange(e.currentTarget.value)} aria-label={isDate?'Data':'Horário'}/>
 </span>
}
