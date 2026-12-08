// Date-only arithmetic uses UTC calendar days, never a local instant.
export const units=['g','kg','ml','l','unit','serving'];
export const nutrientKeys=['energy_kcal','protein_g','carbs_g','fat_g'];
export const unitLabel={g:'g',kg:'kg',ml:'ml',l:'L',unit:'un',serving:'porção'};
export function civilDate(date=new Date(),zone){
 const p=Object.fromEntries(new Intl.DateTimeFormat('pt-BR',{...(zone?{timeZone:zone}:{}),year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day;
}
export function validDate(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s}
export const validTime=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(s);
export function addDays(s,n){if(!validDate(s))throw Error('Data inválida');const d=new Date(s+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
export const weekday=s=>new Date(s+'T00:00:00Z').getUTCDay()||7;
export const monday=s=>addDays(s,1-weekday(s));
export function parseDecimal(s,{min=0,max=100000,scale=3}={}){
 const v=String(s).trim().replace(',','.');if(!(scale===0?/^\d+$/:new RegExp('^\\d+(?:\\.\\d{1,'+scale+'})?
 const n=Number(v);return Number.isFinite(n)&&n>=min&&n<=max?n:null;
}
export function toMilli(n){if(typeof n!=='number'||!Number.isFinite(n)||n<0||n>1000000000||Math.abs(n*1000-Math.round(n*1000))>0.0001)throw Error('Número inválido');return BigInt(Math.round(n*1000))}
export function convertQuantity(q,from,to){let v=toMilli(q);if(v<=0n)throw Error('Quantidade inválida');if(from===to)return {n:v,d:1n};if((from==='kg'&&to==='g')||(from==='l'&&to==='ml'))return {n:v*1000n,d:1n};if((from==='g'&&to==='kg')||(from==='ml'&&to==='l'))return {n:v,d:1000n};throw Error('Unidades incompatíveis; cadastre uma conversão específica.')}
export function portionNutrients(food,quantity,unit){
 const {n,d}=convertQuantity(quantity,unit,food.basis_unit),den=toMilli(food.basis_quantity)*d;
 if(den===0n)throw Error('Porção de referência inválida');
 return Object.fromEntries(nutrientKeys.map(k=>[k,food[k]==null?null:Number((toMilli(food[k])*n+den/2n)/den)/1000]));
}
export function totals(items){return Object.fromEntries(nutrientKeys.map(k=>{let known=0n,missing=0;for(const i of items){if(i[k]==null)missing++;else known+=toMilli(i[k])}return [k,{value:Number(known)/1000,complete:missing===0}]}))}
export function normalizeFood(row){return {...row,basis_quantity:Number(row.basis_quantity),...Object.fromEntries(nutrientKeys.map(k=>[k,row[k]==null?null:Number(row[k])]))}}
export function normalizeItem(row){return {...row,quantity:Number(row.quantity),...Object.fromEntries(nutrientKeys.map(k=>[k,row[k]==null?null:Number(row[k])]))}}
export const numberLabel=(n,digits=1)=>new Intl.NumberFormat('pt-BR',{maximumFractionDigits:digits}).format(n);

export function durationSeconds(hours,minutes,seconds){
 if(![hours,minutes,seconds].every(Number.isInteger)||hours<0||hours>999||minutes<0||minutes>59||seconds<0||seconds>59)throw Error('Duração inválida');
 return hours*3600+minutes*60+seconds;
}
export function durationParts(seconds){if(!Number.isSafeInteger(seconds)||seconds<0||seconds>3599999)throw Error('Duração inválida');return [Math.floor(seconds/3600),Math.floor(seconds%3600/60),seconds%60]}
export const formatDuration=seconds=>durationParts(seconds).map(n=>String(n).padStart(2,'0')).join(':');
export function parseMoneyCents(value){const n=parseDecimal(value,{max:9999999,scale:2});return n===null?null:Math.round(n*100)}
)).test(v))return null;
 const n=Number(v);return Number.isFinite(n)&&n>=min&&n<=max?n:null;
}
export function toMilli(n){if(typeof n!=='number'||!Number.isFinite(n)||n<0||n>1000000000||Math.abs(n*1000-Math.round(n*1000))>0.0001)throw Error('Número inválido');return BigInt(Math.round(n*1000))}
export function convertQuantity(q,from,to){let v=toMilli(q);if(v<=0n)throw Error('Quantidade inválida');if(from===to)return {n:v,d:1n};if((from==='kg'&&to==='g')||(from==='l'&&to==='ml'))return {n:v*1000n,d:1n};if((from==='g'&&to==='kg')||(from==='ml'&&to==='l'))return {n:v,d:1000n};throw Error('Unidades incompatíveis; cadastre uma conversão específica.')}
export function portionNutrients(food,quantity,unit){
 const {n,d}=convertQuantity(quantity,unit,food.basis_unit),den=toMilli(food.basis_quantity)*d;
 if(den===0n)throw Error('Porção de referência inválida');
 return Object.fromEntries(nutrientKeys.map(k=>[k,food[k]==null?null:Number((toMilli(food[k])*n+den/2n)/den)/1000]));
}
export function totals(items){return Object.fromEntries(nutrientKeys.map(k=>{let known=0n,missing=0;for(const i of items){if(i[k]==null)missing++;else known+=toMilli(i[k])}return [k,{value:Number(known)/1000,complete:missing===0}]}))}
export function normalizeFood(row){return {...row,basis_quantity:Number(row.basis_quantity),...Object.fromEntries(nutrientKeys.map(k=>[k,row[k]==null?null:Number(row[k])]))}}
export function normalizeItem(row){return {...row,quantity:Number(row.quantity),...Object.fromEntries(nutrientKeys.map(k=>[k,row[k]==null?null:Number(row[k])]))}}
export const numberLabel=(n,digits=1)=>new Intl.NumberFormat('pt-BR',{maximumFractionDigits:digits}).format(n);

export function durationSeconds(hours,minutes,seconds){
 if(![hours,minutes,seconds].every(Number.isInteger)||hours<0||hours>999||minutes<0||minutes>59||seconds<0||seconds>59)throw Error('Duração inválida');
 return hours*3600+minutes*60+seconds;
}
export function durationParts(seconds){if(!Number.isSafeInteger(seconds)||seconds<0||seconds>3599999)throw Error('Duração inválida');return [Math.floor(seconds/3600),Math.floor(seconds%3600/60),seconds%60]}
export const formatDuration=seconds=>durationParts(seconds).map(n=>String(n).padStart(2,'0')).join(':');
export function parseMoneyCents(value){const n=parseDecimal(value,{max:9999999,scale:2});return n===null?null:Math.round(n*100)}
