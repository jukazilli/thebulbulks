import {DurableObject} from 'cloudflare:workers';
import {nextWeightReminder} from '../../lib/weight-recurrence.mjs';
import {sendPush,validateSubscription,vapidPublicKey} from './web-push.mjs';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const encoder=new TextEncoder();
const ready=env=>env.PUSH_ENABLED==='true'&&!!env.VAPID_PRIVATE_JWK&&!!env.VAPID_SUBJECT&&!!env.INTERNAL_TOKEN;
async function authorized(req,env){
 const token=req.headers.get('Authorization');
 if(!env.INTERNAL_TOKEN||!token||token.length>1024)return false;
 const key=await crypto.subtle.importKey('raw',encoder.encode(env.INTERNAL_TOKEN),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 const sig=await crypto.subtle.sign('HMAC',key,encoder.encode('Bearer '+env.INTERNAL_TOKEN));
 return crypto.subtle.verify('HMAC',key,sig,encoder.encode(token));
}
function configOf(v){
 if(!v||typeof v.enabled!=='boolean'||typeof v.skipIfLogged!=='boolean'||typeof v.timezone!=='string'||v.timezone.length>100||typeof v.startDate!=='string'||typeof v.time!=='string'||!Array.isArray(v.days)||v.days.length>7||v.days.some(d=>!Number.isInteger(d)||d<0||d>6)||!Number.isInteger(v.interval)||v.interval<1||v.interval>365)throw Error('Invalid schedule');
 const config={enabled:v.enabled,frequency:v.frequency,days:[...new Set(v.days)],interval:v.interval,time:v.time,startDate:v.startDate,timezone:v.timezone,skipIfLogged:v.skipIfLogged};
 nextWeightReminder({...config,enabled:true});
 return config;
}
async function loggedToday(env,userId,config,due){
 if(!env.NEON_READ_URL)throw Error('Read-only database unavailable');
 const u=new URL(env.NEON_READ_URL);
 if(!u.hostname.endsWith('.neon.tech'))throw Error('Unexpected database provider');
 const r=await fetch('https://'+u.hostname+'/sql',{method:'POST',headers:{'Content-Type':'application/json','Neon-Connection-String':env.NEON_READ_URL,'Neon-Array-Mode':'true','Neon-Raw-Text-Output':'true'},body:JSON.stringify({query:'SELECT 1 FROM weight_entries WHERE user_id=$1 AND (measured_at AT TIME ZONE $2)::date = ($3::timestamptz AT TIME ZONE $2)::date LIMIT 1',params:[userId,config.timezone,new Date(due).toISOString()]}),redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('Database unavailable');
 const j=await r.json();if(!Array.isArray(j.rows))throw Error('Invalid database response');return j.rows.length>0;
}
export class WeightReminder extends DurableObject{
 async configure(userId,config,subscriptions){
  const next=config.enabled&&subscriptions.length?nextWeightReminder(config):null;
  const state={userId,config,subscriptions,next,generation:crypto.randomUUID(),attempt:0,delivered:[]};
  await this.ctx.storage.transaction(async tx=>{await tx.put('state',state);if(next!==null)await tx.setAlarm(next);else await tx.deleteAlarm()});
  return {enabled:next!==null,nextAt:next===null?null:new Date(next).toISOString(),devices:subscriptions.length};
 }
 async status(){const s=await this.ctx.storage.get('state');return {enabled:!!s?.next,nextAt:s?.next?new Date(s.next).toISOString():null,devices:s?.subscriptions.length||0}}
 async cancel(){await this.ctx.storage.transaction(async tx=>{await tx.delete('state');await tx.deleteAlarm()});return {enabled:false}}
 // Test instance is isolated from all user instances; no external delivery.
 async probe(){const due=Date.now()+10000;await this.ctx.storage.transaction(async tx=>{await tx.put('probe',{due,fired:null});await tx.setAlarm(due)});return {due}}
 async probeStatus(){return await this.ctx.storage.get('probe')||null}
 async alarm(){
  const p=await this.ctx.storage.get('probe');if(p){await this.ctx.storage.put('probe',{...p,fired:Date.now()});return}
  const state=await this.ctx.storage.get('state');if(!state||!state.next||!state.config.enabled)return;
  const {generation,next,config}=state;
  const stillCurrent=async()=>{const cur=await this.ctx.storage.get('state');return cur?.generation===generation&&cur?.next===next};
  const finish=async(retry=false)=>this.ctx.storage.transaction(async tx=>{
   const s=await tx.get('state');if(s?.generation!==generation||s.next!==next)return;
   if(retry&&s.attempt<3&&Date.now()-next<15*60000){s.attempt++;await tx.put('state',s);await tx.setAlarm(Date.now()+s.attempt*60000);return}
   s.next=s.config.enabled&&s.subscriptions.length?nextWeightReminder(s.config,Math.max(Date.now(),next)):null;s.attempt=0;s.delivered=[];await tx.put('state',s);if(s.next!==null)await tx.setAlarm(s.next);else await tx.deleteAlarm();
  });
  if(Date.now()<next){await this.ctx.storage.transaction(async tx=>{const s=await tx.get('state');if(s?.generation===generation&&s.next===next)await tx.setAlarm(next)});return}
  if(!ready(this.env)||Date.now()-next>15*60000){await finish();return}
  if(config.skipIfLogged){try{if(await loggedToday(this.env,state.userId,config,next)){await finish();return}}catch{await finish(true);return}}
  let retry=false;
  for(const sub of state.subscriptions){
   if(state.delivered.includes(sub.endpoint))continue;
   if(!await stillCurrent())return;
   let code;try{code=await sendPush(sub,{title:'Lembrete de peso',body:'Hora de registrar seu peso.',url:'/#peso/registrar',tag:'weight-reminder'},this.env)}catch{retry=true;continue}
   const expired=code===404||code===410,accepted=code>=200&&code<300;
   if(!expired&&!accepted){if(code===429||code>=500)retry=true;continue}
   await this.ctx.storage.transaction(async tx=>{const s=await tx.get('state');if(s?.generation!==generation||s.next!==next)return;if(expired)s.subscriptions=s.subscriptions.filter(x=>x.endpoint!==sub.endpoint);else if(!s.delivered.includes(sub.endpoint))s.delivered.push(sub.endpoint);await tx.put('state',s)});
  }
  await finish(retry);
 }
}
export default {async fetch(req,env){
 const path=new URL(req.url).pathname;
 if(req.method==='GET'&&path==='/health')return reply({service:'thebulbulks-notifications',status:'ok',pushEnabled:ready(env)});
 if(!await authorized(req,env))return reply({error:'Unauthorized'},401);
 if(req.method==='GET'&&path==='/v1/public-key')return env.VAPID_PRIVATE_JWK?reply({publicKey:vapidPublicKey(JSON.parse(env.VAPID_PRIVATE_JWK))}):reply({error:'VAPID not configured'},503);
 if(path==='/internal/probe'){const stub=env.REMINDERS.getByName('diagnostic:v1');if(req.method==='POST')return reply(await stub.probe());if(req.method==='GET')return reply(await stub.probeStatus())}
 if(req.method!=='POST'||!['/v1/configure','/v1/status','/v1/cancel'].includes(path))return reply({error:'Not found'},404);
 try{
  if(Number(req.headers.get('content-length'))>32768)return reply({error:'Too large'},413);
  const reader=req.body?.getReader();if(!reader)return reply({error:'Missing body'},400);const decoder=new TextDecoder();let text='',size=0;for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32768){await reader.cancel();return reply({error:'Too large'},413)}text+=decoder.decode(value,{stream:true})}text+=decoder.decode();
  const b=JSON.parse(text);if(typeof b.userId!=='string'||!b.userId||b.userId.length>200)return reply({error:'Invalid account'},400);
  const stub=env.REMINDERS.getByName('account:'+b.userId);
  if(path==='/v1/status')return reply(await stub.status());
  if(path==='/v1/cancel')return reply(await stub.cancel());
  const config=configOf(b.config);
  if(config.enabled&&(!ready(env)||config.skipIfLogged&&!env.NEON_READ_URL))return reply({error:'Delivery not enabled'},503);
  if(!Array.isArray(b.subscriptions)||b.subscriptions.length>5)return reply({error:'Invalid devices'},400);
  const subscriptions=[...new Map(b.subscriptions.map(validateSubscription).map(x=>[x.endpoint,x])).values()];
  return reply(await stub.configure(b.userId,config,subscriptions));
 }catch{return reply({error:'Invalid request or service unavailable'},400)}
}};
