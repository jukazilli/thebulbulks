export function parseWeight(value){
  const s=String(value).trim().replace(',','.');
  if(!/^\d{1,4}(\.\d{1,3})?$/.test(s))return null;
  const g=Math.round(Number(s)*1000);return g>=1&&g<=1000000?g:null;
}
export const formatWeight=g=>new Intl.NumberFormat('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:3}).format(g/1000);
export function sortedEntries(rows){return [...rows].sort((a,b)=>Date.parse(b.measured_at)-Date.parse(a.measured_at)||String(b.id).localeCompare(String(a.id)))}
export function filterEntries(rows,days,now=Date.now()){
  const sorted=sortedEntries(rows);
  if(!days)return sorted.reverse();
  const start=new Date(now);start.setHours(0,0,0,0);start.setDate(start.getDate()-days+1);
  return sorted.filter(r=>Date.parse(r.measured_at)>=start.getTime()&&Date.parse(r.measured_at)<=now).reverse();
}
export function localDateTime(date=new Date()){
  const p=n=>String(n).padStart(2,'0');
  return [date.getFullYear(),p(date.getMonth()+1),p(date.getDate())].join('-')+'T'+p(date.getHours())+':'+p(date.getMinutes());
}
export function validZone(zone){try{new Intl.DateTimeFormat('en',{timeZone:zone});return true}catch{return false}}
