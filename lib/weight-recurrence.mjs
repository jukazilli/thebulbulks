// Calendar recurrence anchored to local dates, not elapsed milliseconds.
const DAY=86400000;
const pad=n=>String(n).padStart(2,'0');
const key=d=>d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate());
const parts=(formatter,t)=>Object.fromEntries(formatter.formatToParts(t).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
const dayNumber=s=>Date.parse(s+'T00:00:00Z')/DAY;
function localParts(f,t){const p=parts(f,t);return {date:p.year+'-'+p.month+'-'+p.day,time:p.hour+':'+p.minute}}
function utcInstant(f,date,time){
 const target=Date.parse(date+'T'+time+':00Z');
 // Sample offsets on both sides of a possible daylight-saving transition.
 const candidates=new Set();
 for(const shift of [-DAY,0,DAY]){
  const t=target+shift,p=localParts(f,t),offset=Date.parse(p.date+'T'+p.time+':00Z')-t;
  const guess=target-offset,q=localParts(f,guess);
  if(q.date===date&&q.time===time)candidates.add(guess);
 }
 if(candidates.size)return Math.min(...candidates); // repeated local time: first occurrence only
 // Nonexistent local time: first available minute after the requested time on the same date.
 for(let t=target-15*3600000;t<=target+15*3600000;t+=60000){const p=localParts(f,t);if(p.date===date&&p.time>time)return t}
 return null; // Entire civil date skipped.
}
export function nextWeightReminder(config,after=Date.now()){
 if(!config?.enabled)return null;
 const {startDate,frequency,days,interval,time,timezone}=config;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(startDate)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('Invalid schedule');
 const anchor=dayNumber(startDate);if(!Number.isInteger(anchor)||key(new Date(anchor*DAY))!==startDate)throw Error('Invalid date');
 if(!['daily','weekly','biweekly','monthly','custom'].includes(frequency)||frequency==='weekly'&&(!days?.length||days.some(d=>!Number.isInteger(d)||d<0||d>6))||frequency==='custom'&&(!Number.isInteger(interval)||interval<1||interval>365))throw Error('Invalid recurrence');
 const f=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const first=Math.max(anchor,dayNumber(localParts(f,after).date));
 const anchorDate=new Date(anchor*DAY);
 for(let n=first;n<=first+370;n++){
  const d=new Date(n*DAY),elapsed=n-anchor;
  let match=frequency==='daily'||frequency==='weekly'&&days.includes(d.getUTCDay())||frequency==='biweekly'&&elapsed%14===0||frequency==='custom'&&elapsed%interval===0;
  if(frequency==='monthly'){const end=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();match=d.getUTCDate()===Math.min(anchorDate.getUTCDate(),end)}
  if(!match)continue;
  const t=utcInstant(f,key(d),time);if(t!==null&&t>after)return t;
 }
 return null;
}

export function civilDate(timestamp,timezone){const f=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});return localParts(f,timestamp).date}
export function civilTimeToEpoch(date,time,timezone){const f=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});return utcInstant(f,date,time)}
