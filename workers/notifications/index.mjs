import {DurableObject} from 'cloudflare:workers';
import {nextWeightReminder,civilDate} from '../../lib/weight-recurrence.mjs';
import {sendPush,validateSubscription,vapidPublicKey} from './web-push.mjs';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const encoder=new TextEncoder();
import {trainingOccurrences,trainingCompleted} from '../../lib/training-notification.mjs';
const ready=env=>env.PUSH_ENABLED==='true'&&!!env.VAPID_PRIVATE_JWK&&!!env.VAPID_SUBJECT&&!!env.INTERNAL_TOKEN&&!!env.NEON_READ_URL;
async function authorized(req,env){
 const token=req.headers.get('Authorization');
 if(!env.INTERNAL_TOKEN||!token||token.length>1024)return false;
 const key=await crypto.subtle.importKey('raw',encoder.encode(env.INTERNAL_TOKEN),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 const sig=await crypto.subtle.sign('HMAC',key,encoder.encode('Bearer '+env.INTERNAL_TOKEN));
 return crypto.subtle.verify('HMAC',key,sig,encoder.encode(token));
}

// Only restricted notification_feed views are readable with this credential.
async function query(env,query,params){
 const connection=env.NEON_READ_URL.trim(),u=new URL(connection);
 if(!['postgres:','postgresql:'].includes(u.protocol)||!/^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(u.hostname))throw Error('Unexpected database provider');
 // Match the Neon serverless driver's fetchEndpoint: regional api host, not the PostgreSQL endpoint host.
 const endpoint='https://'+u.hostname.replace(/^[^.]+\./,'api.')+'/sql';
 let r;try{r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Neon-Connection-String':connection,'Neon-Array-Mode':'false','Neon-Raw-Text-Output':'true'},body:JSON.stringify({query,params}),redirect:'manual',signal:AbortSignal.timeout(10000)})}catch(e){console.warn(JSON.stringify({event:'neon_http_failure',kind:e?.name==='TimeoutError'||e?.name==='AbortError'?'timeout':'network',errorType:e?.name||'Error'}));throw Error('Database unavailable')}
 if(!r.ok){console.warn(JSON.stringify({event:'neon_http_failure',status:r.status,kind:r.status>=300&&r.status<400?'redirect_blocked':'http'}));await r.body?.cancel();throw Error('Database unavailable')}
 const j=await r.json();if(!Array.isArray(j.rows))throw Error('Invalid database response');return j.rows;
}
const POLL=5*60000,GRACE=15*60000;
const json=v=>typeof v==='string'?JSON.parse(v):v;
const truth=v=>v===true||v==='true'||v==='t';
async function feed(env,userId){
 const rows=await query(env,'SELECT p.*,coalesce((SELECT jsonb_agg(d.subscription) FROM (SELECT subscription FROM notification_feed.devices WHERE user_id=$1 ORDER BY endpoint LIMIT 10) d),\'[]\'::jsonb) AS subscriptions FROM notification_feed.preferences p WHERE p.user_id=$1',[userId]);
 const p=rows[0];if(!p)return null;
 const subscriptions=[];for(const s of json(p.subscriptions)||[]){try{subscriptions.push(validateSubscription(s))}catch{}}
 return {training:truth(p.training),weighing:truth(p.weighing),timezone:p.timezone,reminder:json(p.reminder),subscriptions};
}
export class WeightReminder extends DurableObject{
 async sync(userId){
  const state=await this.ctx.storage.get('v2')||{userId,weightDue:null,weightSignature:null,ledger:{},invalid:[]};
  // Reconciliation does not replace an existing due occurrence or delivery ledger.
  state.userId=userId;state.generation=crypto.randomUUID();
  await this.ctx.storage.transaction(async tx=>{await tx.put('v2',state);await tx.setAlarm(Date.now()+1000)});
  return {queued:true,databaseReady:state.databaseReady===true};
 }
 async testActivation(userId,endpoint,verifiedDevice=null){
  // This optional subscription is supplied only by the authenticated application server after its own DB ownership and consent check. Never accept it from a browser directly.
  let device;if(verifiedDevice){try{device=validateSubscription(verifiedDevice)}catch{return {accepted:false,reason:'not_registered'}}if(device.endpoint!==endpoint)return {accepted:false,reason:'not_registered'};}
  else{let p;try{p=await feed(this.env,userId)}catch{console.warn(JSON.stringify({event:'activation_test',result:'database_unavailable'}));return {accepted:false,reason:'database_unavailable'}}device=p?.subscriptions.find(d=>d.endpoint===endpoint);if(!device||!(p.training||p.weighing))return {accepted:false,reason:'not_registered'}; }
  const hash=await crypto.subtle.digest('SHA-256',encoder.encode(endpoint));const key='test:'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
  const reserved=await this.ctx.storage.transaction(async tx=>{const last=await tx.get(key);if(last&&Date.now()-last<30000)return false;await tx.put(key,Date.now());return true});
  if(!reserved)return {accepted:false,reason:'rate_limit'};
  try{const status=await sendPush(device,{kind:'activation'},this.env);console.info(JSON.stringify({event:'activation_test',status}));return {accepted:status>=200&&status<300,reason:status>=200&&status<300?null:status===404||status===410?'expired':'push_rejected'} }catch(e){console.warn(JSON.stringify({event:'activation_test',result:'transport_error',stage:e?.stage||'unknown',errorType:e?.cause?.name||e?.name||'Error'}));return {accepted:false,reason:'transport_error'}}
 }
 async status(){const s=await this.ctx.storage.get('v2');return {scheduled:!!(await this.ctx.storage.getAlarm()),weightNextAt:s?.weightDue?new Date(s.weightDue).toISOString():null}}
 async probe(){const due=Date.now()+10000;await this.ctx.storage.transaction(async tx=>{await tx.put('probe',{due,fired:null});await tx.setAlarm(due)});return {due}}
 async probeStatus(){return await this.ctx.storage.get('probe')||null}
 async alarm(){
  const p=await this.ctx.storage.get('probe');if(p){await this.ctx.storage.put('probe',{...p,fired:Date.now()});return}
  const s=await this.ctx.storage.get('v2');if(!s)return;
  const generation=s.generation,now=Date.now();
  const current=async()=>{const v=await this.ctx.storage.get('v2');return v?.generation===generation};
  const persist=async(next)=>this.ctx.storage.transaction(async tx=>{const v=await tx.get('v2');if(v?.generation!==generation)return false;await tx.put('v2',s);if(next!==undefined){if(next===null)await tx.deleteAlarm();else await tx.setAlarm(Math.max(Date.now()+1000,next))}return true});
  if(!ready(this.env)){await persist(null);return}
  let p2;try{p2=await feed(this.env,s.userId);s.databaseReady=true;console.info(JSON.stringify({event:'notification_feed',result:'ok'}))}catch{s.databaseReady=false;await persist(now+POLL);return}
  if(!p2||!p2.subscriptions.length||!p2.training&&!p2.weighing){s.weightDue=null;s.weightSignature=null;await persist(null);return}
  s.ledger=Object.fromEntries(Object.entries(s.ledger||{}).filter(([,t])=>now-t<2*86400000));s.invalid=(s.invalid||[]).filter(x=>p2.subscriptions.some(d=>d.endpoint===x));
  const devices=p2.subscriptions.filter(x=>!s.invalid.includes(x.endpoint));
  if(!devices.length){await persist(null);return}
  const events=[];let next=null;
  const config=p2.weighing&&p2.reminder?.enabled?p2.reminder:null;
  const signature=config?JSON.stringify(config):null;
  if(signature!==s.weightSignature){s.weightSignature=signature;s.weightDue=config?nextWeightReminder(config,now):null}
  if(config&&s.weightDue!==null){
   if(s.weightDue<=now&&now-s.weightDue>GRACE)s.weightDue=nextWeightReminder(config,now);
   if(s.weightDue<=now&&s.weightDue!==null){
    let skip=false;try{if(config.skipIfLogged){const rows=await query(this.env,'SELECT 1 FROM notification_feed.weight_dates WHERE user_id=$1 AND (measured_at AT TIME ZONE $2)::date=$3::date LIMIT 1',[s.userId,config.timezone,civilDate(s.weightDue,config.timezone)]);skip=rows.length>0}}catch{await persist(now+60000);return}
    if(skip)s.weightDue=nextWeightReminder(config,now);else events.push({key:'weight:'+s.weightDue,kind:'weight',due:s.weightDue});
   }
   if(s.weightDue!==null)next=s.weightDue>now?s.weightDue:now+60000;
  }
  if(p2.training){
   next=next===null?now+POLL:Math.min(next,now+POLL);
   try{
    const routines=(await query(this.env,'SELECT id,days,time,exceptions,group_id,group_schedule FROM notification_feed.routines WHERE user_id=$1',[s.userId])).map(r=>({...r,days:json(r.days),exceptions:json(r.exceptions),group_schedule:json(r.group_schedule)}));
    let cycleHistory=[];
    if(routines.some(r=>r.group_schedule&&r.group_schedule.mode)){
     const starts=routines.map(r=>r.group_schedule?.startDate).filter(Boolean).sort();
     const since=starts.length?Math.min(now-2*86400000,Date.parse(starts[0]+'T00:00:00Z')-86400000):now-2*86400000;
     cycleHistory=await query(this.env,'SELECT occurrence_key,routine_id,started_at FROM notification_feed.workouts WHERE user_id=$1 AND started_at >= $2::timestamptz',[s.userId,new Date(since).toISOString()]);
    }
    const candidates=trainingOccurrences(routines,p2.timezone,now-GRACE,now+POLL,cycleHistory,now);
    const due=candidates.filter(x=>x.due<=now),future=candidates.find(x=>x.due>now);
    if(future)next=Math.min(next,future.due);
    if(due.length){const records=await query(this.env,'SELECT occurrence_key,routine_id,started_at FROM notification_feed.workouts WHERE user_id=$1 AND (occurrence_key=ANY($2::text[]) OR (occurrence_key IS NULL AND started_at >= $3::timestamptz))',[s.userId,'{'+due.map(x=>x.key).join(',')+'}',new Date(now-2*86400000).toISOString()]);for(const x of due)if(!trainingCompleted(x,records,p2.timezone))events.push({key:'training:'+x.key+':'+x.due,kind:'training',due:x.due})}
   }catch{next=Math.min(next,now+60000)}
  }
  if(!await persist(undefined))return;
  for(const event of events){
   let retry=false;
   for(const device of devices){
    if(s.invalid.includes(device.endpoint)||!await current())continue;
    const digest=await crypto.subtle.digest('SHA-256',encoder.encode(event.key+'|'+device.endpoint));const key=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
    if(s.ledger[key])continue;
    // Re-read current consent before delivery, including logout and revoked devices.
    let fresh;try{fresh=await feed(this.env,s.userId)}catch{retry=true;continue}
    if(!fresh||!fresh.subscriptions.some(d=>d.endpoint===device.endpoint)||!(event.kind==='weight'?fresh.weighing&&fresh.reminder?.enabled&&JSON.stringify(fresh.reminder)===signature:fresh.training))continue;
    if(!await current())return;
    let code;try{code=await sendPush(device,{kind:event.kind,tag:event.kind==='weight'?'weight-reminder':'training-reminder'},this.env)}catch{retry=true;continue}
    if(code===404||code===410)s.invalid.push(device.endpoint);
    else if(code>=200&&code<300)s.ledger[key]=Date.now();
    else if(code===429||code>=500)retry=true;
    else s.ledger[key]=Date.now();
    if(!await persist(undefined))return;
   }
   if(event.kind==='weight'&&!retry){s.weightDue=nextWeightReminder(config,now);next=p2.training?Math.min(next??now+POLL,s.weightDue??Infinity):s.weightDue}
   if(retry)next=Math.min(next??Infinity,now+60000);
  }
  if(!Number.isFinite(next))next=null;
  await persist(next);
 }
}
export default {async fetch(req,env){
 const path=new URL(req.url).pathname;
 if(req.method==='GET'&&path==='/health')return reply({service:'thebulbulks-notifications',status:'ok',pushEnabled:ready(env)});
 if(!await authorized(req,env))return reply({error:'Unauthorized'},401);
 if(req.method==='GET'&&path==='/v1/public-key')return env.VAPID_PRIVATE_JWK?reply({publicKey:vapidPublicKey(JSON.parse(env.VAPID_PRIVATE_JWK))}):reply({error:'VAPID not configured'},503);
 if(path==='/internal/probe'){const stub=env.REMINDERS.getByName('diagnostic:v2');if(req.method==='POST')return reply(await stub.probe());if(req.method==='GET')return reply(await stub.probeStatus())}
 if(req.method!=='POST'||!['/v2/sync','/v2/status','/v2/test'].includes(path))return reply({error:'Not found'},404);
 try{
  if(!ready(env))return reply({error:'Delivery not enabled'},503);
  const reader=req.body?.getReader();if(!reader)return reply({error:'Missing body'},400);const decoder=new TextDecoder();let raw='',size=0;for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();return reply({error:'Too large'},413)}raw+=decoder.decode(value,{stream:true})}raw+=decoder.decode();
  const b=JSON.parse(raw);if(typeof b.userId!=='string'||!b.userId||b.userId.length>200)return reply({error:'Invalid account'},400);
  const stub=env.REMINDERS.getByName('account:'+b.userId);
  if(path==='/v2/test'){const endpoint=b.subscription?.endpoint??b.endpoint;if(typeof endpoint!=='string'||endpoint.length>2048)return reply({error:'Invalid device'},400);return reply(await stub.testActivation(b.userId,endpoint,b.subscription??null))}
  return reply(path==='/v2/sync'?await stub.sync(b.userId):await stub.status());
 }catch{return reply({error:'Service unavailable'},503)}
}};
