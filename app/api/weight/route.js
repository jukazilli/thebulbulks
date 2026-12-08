import {auth} from '../../../lib/auth';
import {neon} from '@neondatabase/serverless';
import {z} from 'zod';
import {syncNotifications,workerConfigured} from '../../../lib/notifications-server';
import {validZone} from '../../../lib/weight.mjs';
export const dynamic='force-dynamic';
const reply=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'private, no-store'}});
const grams=z.number().int().min(1).max(1000000);
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const d=new Date(s+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s});
const reminder=z.object({enabled:z.boolean(),frequency:z.enum(['daily','weekly','biweekly','monthly','custom']),days:z.array(z.number().int().min(0).max(6)).max(7),interval:z.number().int().min(1).max(365),time:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),startDate:date,timezone:z.string().min(1).max(100).refine(validZone),skipIfLogged:z.boolean()}).strict().refine(v=>v.frequency!=='weekly'||v.days.length>0);
const input=z.discriminatedUnion('action',[
 z.object({action:z.literal('entry'),id:z.string().uuid(),weight_grams:grams,measured_at:z.string().datetime({offset:true}),note:z.string().trim().max(500)}).strict(),
 z.object({action:z.literal('delete'),id:z.string().uuid()}).strict(),
 z.object({action:z.literal('goal'),goal_grams:grams.nullable(),goal_date:date.nullable()}).strict(),
 z.object({action:z.literal('reminder'),reminder}).strict()
]);
async function account(req){const {data}=await auth.getSession();const id=data?.user?.id;if(!id)return {error:reply({error:'Entre novamente.'},401)};if(req.headers.get('x-bulbulks-account')!==id)return {error:reply({error:'Conta diferente. Entre novamente.'},403)};return {id}}
async function snapshot(sql,id){const [entries,prefs]=await Promise.all([sql`SELECT id,weight_grams,measured_at,note FROM weight_entries WHERE user_id=${id} ORDER BY measured_at DESC,id DESC`,sql`SELECT goal_grams,goal_date,reminder FROM weight_preferences WHERE user_id=${id}`]);return {entries,preferences:prefs[0]||{goal_grams:null,goal_date:null,reminder:null},pushAvailable:workerConfigured()}}
export async function GET(req){try{const a=await account(req);if(a.error)return a.error;return reply(await snapshot(neon(process.env.DATABASE_URL),a.id))}catch{return reply({error:'Não foi possível carregar o peso.'},503)}}
export async function POST(req){try{
 const origin=req.headers.get('origin');if(origin&&origin!==new URL(req.url).origin)return reply({error:'Origem inválida.'},403);
 const a=await account(req);if(a.error)return a.error;const id=a.id,raw=await req.text();if(raw.length>8192)return reply({error:'Dados muito grandes.'},413);
 let body;try{body=JSON.parse(raw)}catch{return reply({error:'Dados inválidos.'},400)}
 const p=input.safeParse(body);if(!p.success)return reply({error:'Confira os dados informados.'},400);const v=p.data,sql=neon(process.env.DATABASE_URL);
 if(v.action==='entry'){if(Date.parse(v.measured_at)>Date.now()+60000)return reply({error:'A pesagem não pode estar no futuro.'},400);await sql`INSERT INTO weight_entries(user_id,id,weight_grams,measured_at,note) VALUES(${id},${v.id}::uuid,${v.weight_grams},${v.measured_at}::timestamptz,${v.note}) ON CONFLICT(user_id,id) DO UPDATE SET weight_grams=EXCLUDED.weight_grams,measured_at=EXCLUDED.measured_at,note=EXCLUDED.note,updated_at=now()`}
 if(v.action==='delete')await sql`DELETE FROM weight_entries WHERE user_id=${id} AND id=${v.id}::uuid`;
 if(v.action==='goal')await sql`INSERT INTO weight_preferences(user_id,goal_grams,goal_date) VALUES(${id},${v.goal_grams},${v.goal_grams?v.goal_date:null}::date) ON CONFLICT(user_id) DO UPDATE SET goal_grams=EXCLUDED.goal_grams,goal_date=EXCLUDED.goal_date,updated_at=now()`;
 if(v.action==='reminder')await sql`INSERT INTO weight_preferences(user_id,reminder) VALUES(${id},${JSON.stringify(v.reminder)}::jsonb) ON CONFLICT(user_id) DO UPDATE SET reminder=EXCLUDED.reminder,updated_at=now()`;
 return reply({...await snapshot(sql,id),...(v.action==='reminder'?{notificationSynced:await syncNotifications(id)}:{})})
 }catch{return reply({error:'Não foi possível salvar.'},503)}}
