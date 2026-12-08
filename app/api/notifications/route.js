import {auth} from '../../../lib/auth';
import {neon} from '@neondatabase/serverless';
import {z} from 'zod';
import {validZone} from '../../../lib/weight.mjs';
import {validateSubscription} from '../../../workers/notifications/web-push.mjs';
import {workerConfigured,syncNotifications,notificationServiceReady,testNotification} from '../../../lib/notifications-server';
export const dynamic='force-dynamic';
const reply=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'private, no-store'}});
const zone=z.string().max(100).refine(validZone);
const endpoint=z.string().url().max(2048);
const sub=z.object({endpoint,keys:z.object({p256dh:z.string().max(100),auth:z.string().max(30)})});
const input=z.discriminatedUnion('action',[
 z.object({action:z.literal('preferences'),training:z.boolean(),weighing:z.boolean(),timezone:zone,subscription:sub.optional(),endpoint:endpoint.optional()}),
 z.object({action:z.literal('attach'),timezone:zone,subscription:sub}),
 z.object({action:z.literal('detach'),endpoint}),
 z.object({action:z.literal('sync')}),
 z.object({action:z.literal('test'),endpoint})
]);
async function account(req){const {data}=await auth.getSession();const id=data?.user?.id;if(!id)return {error:reply({error:'Entre novamente.'},401)};if(req.headers.get('x-bulbulks-account')!==id)return {error:reply({error:'Conta diferente. Entre novamente.'},403)};return {id}}
async function snapshot(sql,id){
 const available=await notificationServiceReady();
 const rows=await sql`SELECT prompted,training,weighing,timezone FROM notification_preferences WHERE user_id=${id}`;
 const w=await sql`SELECT reminder FROM weight_preferences WHERE user_id=${id}`;
 return {preferences:rows[0]||{prompted:false,training:false,weighing:false,timezone:null},weightScheduled:!!w[0]?.reminder?.enabled,available,publicKey:available?process.env.NOTIFICATIONS_VAPID_PUBLIC_KEY:null};
}
export async function GET(req){try{const a=await account(req);if(a.error)return a.error;return reply(await snapshot(neon(process.env.DATABASE_URL),a.id))}catch{return reply({error:'Não foi possível carregar as notificações.'},503)}}
export async function POST(req){try{
 const origin=req.headers.get('origin');if(origin&&origin!==new URL(req.url).origin)return reply({error:'Origem inválida.'},403);
 const a=await account(req);if(a.error)return a.error;const id=a.id;
 const raw=await req.text();if(raw.length>10000)return reply({error:'Dados muito grandes.'},413);
 let parsed;try{parsed=input.safeParse(JSON.parse(raw))}catch{return reply({error:'Dados inválidos.'},400)}
 if(!parsed.success)return reply({error:'Dados inválidos.'},400);
 const v=parsed.data,sql=neon(process.env.DATABASE_URL);let subscription;
 if(v.action==='test'){const rows=await sql`SELECT d.subscription FROM notification_devices d JOIN notification_preferences p USING(user_id) WHERE d.user_id=${id} AND d.endpoint=${v.endpoint} AND (p.training OR p.weighing)`;if(!rows.length)return reply({error:'Este aparelho não está inscrito.'},409);return reply(await testNotification(id,validateSubscription(rows[0].subscription)))}
 if(v.subscription){try{subscription=validateSubscription(v.subscription)}catch{return reply({error:'Inscrição de notificações inválida.'},400)}}
 if(subscription&&!await notificationServiceReady())return reply({error:'Serviço de notificações ainda indisponível.'},503);
 if(v.action==='preferences'){
  await sql.transaction([
   sql`INSERT INTO notification_preferences(user_id,prompted,training,weighing,timezone) VALUES(${id},true,${v.training},${v.weighing},${v.timezone}) ON CONFLICT(user_id) DO UPDATE SET prompted=true,training=EXCLUDED.training,weighing=EXCLUDED.weighing,timezone=EXCLUDED.timezone,updated_at=now()`,
   ...(subscription?[sql`INSERT INTO notification_devices(endpoint,user_id,subscription) VALUES(${subscription.endpoint},${id},${JSON.stringify(subscription)}::jsonb) ON CONFLICT(endpoint) DO UPDATE SET user_id=EXCLUDED.user_id,subscription=EXCLUDED.subscription,updated_at=now()`]:[]),
   ...(!v.training&&!v.weighing?[sql`DELETE FROM notification_devices WHERE user_id=${id}`]:[])
  ]);
 }else if(v.action==='attach'){
  // Do not re-enable account categories simply because a browser grants permission.
  await sql.transaction([
   sql`INSERT INTO notification_preferences(user_id,prompted,timezone) VALUES(${id},true,${v.timezone}) ON CONFLICT(user_id) DO UPDATE SET timezone=EXCLUDED.timezone,updated_at=now()`,
   sql`INSERT INTO notification_devices(endpoint,user_id,subscription) SELECT ${subscription.endpoint},${id},${JSON.stringify(subscription)}::jsonb WHERE EXISTS(SELECT 1 FROM notification_preferences WHERE user_id=${id} AND (training OR weighing)) ON CONFLICT(endpoint) DO UPDATE SET user_id=EXCLUDED.user_id,subscription=EXCLUDED.subscription,updated_at=now()`
  ]);
 }else if(v.action==='detach')await sql`DELETE FROM notification_devices WHERE user_id=${id} AND endpoint=${v.endpoint}`;
 const synced=await syncNotifications(id);
 return reply({...await snapshot(sql,id),synced})
 }catch{return reply({error:'Não foi possível salvar as notificações.'},503)}}
