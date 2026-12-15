import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {webcrypto} from 'node:crypto';
const source=readFileSync(new URL('../workers/notifications/index.mjs',import.meta.url),'utf8').replace(/^import .+;\r?\n/gm,'').replace(/^export default /gm,'const handler = ').replace(/^export /gm,'');
const env={NEON_READ_URL:'postgresql://reader:dummy@ep-example-pooler.c-5.us-east-1.aws.neon.tech/neondb?sslmode=require',INTERNAL_TOKEN:'synthetic-token',VAPID_PRIVATE_JWK:'{}',VAPID_SUBJECT:'https://example.com',PUSH_ENABLED:'true'};
const device={endpoint:'https://web.push.apple.com/synthetic',keys:{p256dh:'synthetic',auth:'synthetic'}};
function setup({failDb=false,consent=true,pushStatus=201}={}){
 const storage=new Map(),calls=[],logs=[];let sends=0;
 const tx={get:async k=>storage.get(k),put:async(k,v)=>storage.set(k,v),setAlarm:async()=>{},deleteAlarm:async()=>{}};
 class DurableObject{constructor(){this.env=env;this.ctx={storage:{...tx,transaction:fn=>fn(tx)}}}}
 const fetch=async(url,options)=>{calls.push({url,options});if(failDb)throw new TypeError('network');return Response.json({rows:[{training:consent?'t':'f',weighing:'f',timezone:'UTC',reminder:null,subscriptions:JSON.stringify([device])}]})};
 const sendPush=async(sub,payload)=>{assert.equal(sub.endpoint,device.endpoint);assert.equal(payload.kind,'activation');sends++;return pushStatus};
 const {WeightReminder}=new Function('DurableObject','sendPush','validateSubscription','vapidPublicKey','nextWeightReminder','civilDate','trainingOccurrences','trainingCompleted','fetch','crypto','console',source+'\nreturn {WeightReminder,handler};')(DurableObject,sendPush,x=>x,()=>'',()=>null,()=>'',()=>[],()=>false,fetch,webcrypto,{info:x=>logs.push(x),warn:x=>logs.push(x)});
 return {object:new WeightReminder(),calls,logs,sends:()=>sends};
}
test('activation sends only after a successful database query and matching opt-in',async()=>{const s=setup();assert.equal((await s.object.testActivation('synthetic-user',device.endpoint)).accepted,true);assert.equal(s.calls[0].url,'https://api.c-5.us-east-1.aws.neon.tech/sql');assert.equal(s.calls[0].options.redirect,'manual');assert.equal(s.sends(),1);assert.equal((await s.object.testActivation('synthetic-user',device.endpoint)).reason,'rate_limit');assert.equal(s.sends(),1)});
test('network failure prevents delivery and reports the real stage',async()=>{const s=setup({failDb:true});assert.equal((await s.object.testActivation('synthetic-user',device.endpoint)).reason,'database_unavailable');assert.equal(s.sends(),0)});
test('no consent or different device cannot trigger delivery',async()=>{const a=setup({consent:false}),b=setup();assert.equal((await a.object.testActivation('synthetic-user',device.endpoint)).reason,'not_registered');assert.equal((await b.object.testActivation('synthetic-user','https://web.push.apple.com/other')).reason,'not_registered');assert.equal(a.sends()+b.sends(),0)});
test('push provider rejection and expiration are not success',async()=>{for(const [status,reason] of [[403,'push_rejected'],[410,'expired']]){const s=setup({pushStatus:status});assert.deepEqual(await s.object.testActivation('synthetic-user',device.endpoint),{accepted:false,reason})}});

test('authenticated server-verified subscription isolates push transport from the Worker database connection',async()=>{const s=setup({failDb:true});assert.equal((await s.object.testActivation('synthetic-user',device.endpoint,device)).accepted,true);assert.equal(s.calls.length,0);assert.equal(s.sends(),1);const wrong=setup({failDb:true});assert.equal((await wrong.object.testActivation('synthetic-user','https://web.push.apple.com/other',device)).reason,'not_registered');assert.equal(wrong.sends(),0)});
