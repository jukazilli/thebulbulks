import {auth} from '../../../lib/auth';
import {neon} from '@neondatabase/serverless';
import {z} from 'zod';
import {PART_KEYS,isValidPartSide} from '../../../lib/measurements.mjs';

export const dynamic='force-dynamic';
const reply=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'private, no-store'}});
const entryFields={
 id:z.string().uuid(),
 part:z.enum(PART_KEYS),
 side:z.enum(['center','left','right']),
 value_mm:z.number().int().min(50).max(3000),
 measured_at:z.string().datetime({offset:true}),
 note:z.string().trim().max(500)
};
const entryItem=z.object(entryFields).strict().refine(v=>isValidPartSide(v.part,v.side));
const input=z.discriminatedUnion('action',[
 z.object({action:z.literal('entry'),...entryFields}).strict(),
 z.object({action:z.literal('batch'),entries:z.array(entryItem).min(1).max(18)}).strict(),
 z.object({action:z.literal('delete'),id:z.string().uuid()}).strict()
]).refine(v=>v.action!=='entry'||isValidPartSide(v.part,v.side));

async function account(req){
 const {data}=await auth.getSession();
 const id=data?.user?.id;
 if(!id)return {error:reply({error:'Entre novamente.'},401)};
 if(req.headers.get('x-bulbulks-account')!==id)return {error:reply({error:'Conta diferente. Entre novamente.'},403)};
 return {id};
}

async function snapshot(sql,id){
 const entries=await sql`SELECT id,part,side,value_mm,measured_at,note FROM body_measurements WHERE user_id=${id} ORDER BY measured_at DESC,id DESC`;
 return {entries};
}

export async function GET(req){
 try{
  const a=await account(req);
  if(a.error)return a.error;
  return reply(await snapshot(neon(process.env.DATABASE_URL),a.id));
 }catch{
  return reply({error:'Não foi possível carregar as medidas.'},503);
 }
}

export async function POST(req){
 try{
  const origin=req.headers.get('origin');
  if(origin&&origin!==new URL(req.url).origin)return reply({error:'Origem inválida.'},403);
  const a=await account(req);
  if(a.error)return a.error;
  const id=a.id,raw=await req.text();
  if(raw.length>32768)return reply({error:'Dados muito grandes.'},413);
  let body;
  try{body=JSON.parse(raw)}catch{return reply({error:'Dados inválidos.'},400)}
  const p=input.safeParse(body);
  if(!p.success)return reply({error:'Confira os dados informados.'},400);
  const v=p.data,sql=neon(process.env.DATABASE_URL);
  if(v.action==='entry'){
   if(Date.parse(v.measured_at)>Date.now()+60000)return reply({error:'A medida não pode estar no futuro.'},400);
   await sql`INSERT INTO body_measurements(user_id,id,part,side,value_mm,measured_at,note) VALUES(${id},${v.id}::uuid,${v.part},${v.side},${v.value_mm},${v.measured_at}::timestamptz,${v.note}) ON CONFLICT(user_id,id) DO UPDATE SET part=EXCLUDED.part,side=EXCLUDED.side,value_mm=EXCLUDED.value_mm,measured_at=EXCLUDED.measured_at,note=EXCLUDED.note,updated_at=now()`;
  }else if(v.action==='batch'){
   if(v.entries.some(item=>Date.parse(item.measured_at)>Date.now()+60000))return reply({error:'A medida não pode estar no futuro.'},400);
   await sql.transaction(v.entries.map(item=>sql`INSERT INTO body_measurements(user_id,id,part,side,value_mm,measured_at,note) VALUES(${id},${item.id}::uuid,${item.part},${item.side},${item.value_mm},${item.measured_at}::timestamptz,${item.note}) ON CONFLICT(user_id,id) DO UPDATE SET part=EXCLUDED.part,side=EXCLUDED.side,value_mm=EXCLUDED.value_mm,measured_at=EXCLUDED.measured_at,note=EXCLUDED.note,updated_at=now()`));
  }else if(v.action==='delete'){
   await sql`DELETE FROM body_measurements WHERE user_id=${id} AND id=${v.id}::uuid`;
  }
  return reply(await snapshot(sql,id));
 }catch{
  return reply({error:'Não foi possível salvar.'},503);
 }
}
