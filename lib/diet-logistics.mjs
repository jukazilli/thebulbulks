import {toMilli,convertQuantity,addDays,validDate} from './diet-model.mjs';
const safe=n=>{if(n<0n||n>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Valor fora do limite');return Number(n)};
const ceil=(n,d)=>(n+d-1n)/d;
const rounded=(n,d)=>(n+d/2n)/d;
export const baseUnit=u=>u==='kg'?'g':u==='l'?'ml':u;
export function rangeDays(from,to){if(!validDate(from)||!validDate(to)||from>to||to>addDays(from,13))throw Error('Período inválido');const out=[];for(let d=from;d<=to;d=addDays(d,1))out.push(d);return out}
// Aggregate immutable plan ingredients for each occurrence, not each unique plan.
export function aggregateIngredients(rows){
 const map=new Map();
 for(const r of rows){
  const unit=baseUnit(r.unit),key=[r.food_id,r.food_name,r.preparation,unit].join('|');
  const q=convertQuantity(Number(r.quantity),r.unit,unit);
  const item=map.get(key)||{food_id:r.food_id,name:r.food_name,preparation:r.preparation,unit,milli:0n};
  item.milli+=q.n/q.d;map.set(key,item);
 }
 return [...map.values()].map(({milli,...r})=>({...r,quantity:safe(milli)/1000})).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
}
export function purchaseSuggestion(item,setting){
 let q=toMilli(item.quantity),preparation=item.preparation;
 // Yield is only applicable to mass and when explicitly configured. Never assume a conversion.
 if(preparation==='prepared'&&item.unit==='g'&&setting?.yield_percent!=null){
  const yieldBasis=Math.round(Number(setting.yield_percent)*100);
  if(yieldBasis<=0||yieldBasis>10000)throw Error('Rendimento inválido');
  q=ceil(q*10000n,BigInt(yieldBasis));preparation='raw';
 }
 let estimated_cents=null;
 if(setting?.price_cents!=null&&setting.price_quantity!=null){
  const basis=toMilli(Number(setting.price_quantity));if(basis<=0n)throw Error('Preço de referência inválido');
  estimated_cents=safe(rounded(q*BigInt(setting.price_cents),basis));
 }
 return {...item,quantity:safe(q)/1000,preparation,estimated_cents,yieldMissing:item.preparation==='prepared'&&item.unit==='g'&&setting?.yield_percent==null};
}
export function shoppingTotals(items){
 return items.reduce((s,i)=>({estimated:s.estimated+(i.estimated_cents??0),actual:s.actual+(i.purchased?(i.actual_cents??0):0),missingEstimate:s.missingEstimate+(i.estimated_cents==null?1:0),missingActual:s.missingActual+(i.purchased&&i.actual_cents==null?1:0),purchased:s.purchased+(i.purchased?1:0),count:s.count+1}),{estimated:0,actual:0,missingEstimate:0,missingActual:0,purchased:0,count:0});
}
