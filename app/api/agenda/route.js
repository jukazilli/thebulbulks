import {auth} from '../../../lib/auth';import {neon} from '@neondatabase/serverless';import {z} from 'zod';import {isDateKey,applyScheduleChange,occurrenceId} from '../../../lib/agenda.mjs';import {isCyclicSchedule} from '../../../lib/cycle-schedule.mjs';
export const dynamic='force-dynamic';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const date=z.string().refine(isDateKey),time=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const slot=z.object({date,time,cancelled:z.boolean()}).strict();
const input=z.object({routineId:z.string().uuid(),originalDate:date,base:slot,desired:slot.refine(x=>!x.cancelled)}).strict();
export async function PATCH(req){
 try{
 const origin=req.headers.get('origin');if(origin&&origin!==new URL(req.url).origin)return reply({error:'Origem inválida.'},403);
 const {data}=await auth.getSession(),id=data?.user?.id;
 if(!id)return reply({error:'Entre novamente.'},401);
 if(req.headers.get('x-bulbulks-account')!==id)return reply({error:'Conta diferente.'},403);
 const raw=await req.text();if(raw.length>4000)return reply({error:'Dados inválidos.'},413);
 const parsed=input.safeParse(JSON.parse(raw));if(!parsed.success)return reply({error:'Confira a data e o horário.'},400);
 const op=parsed.data,sql=neon(process.env.DATABASE_URL),key=op.routineId+':'+op.originalDate,workoutId=await occurrenceId(key);
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date());
 for(let attempt=0;attempt<4;attempt++){
 const [item]=await sql`SELECT id,kind,payload,revision,updated_at FROM training_items WHERE user_id=${id} AND id=${op.routineId}::uuid AND kind='routine'`;
 if(!item)return reply({error:'Rotina não encontrada.'},404);
 let context=null;
 if(item.payload?.groupId){
  const [group]=await sql`SELECT schedule FROM routine_groups WHERE user_id=${id} AND id=${item.payload.groupId}::uuid AND NOT deleted`;
  if(isCyclicSchedule(group?.schedule)){
   const groupRoutines=await sql`SELECT id,kind,payload,revision,updated_at FROM training_items WHERE user_id=${id} AND kind='routine' AND (payload->>'groupId')::uuid=${item.payload.groupId}::uuid AND NOT coalesce((payload->>'archived')::boolean,false)`;
   let history=[];
   if(group.schedule.advanceMode!=='calendar'&&groupRoutines.length){
    const rIds=groupRoutines.map(r=>r.id),minMs=Date.parse(group.schedule.startDate+'T00:00:00Z')-86400000;
    history=await sql`SELECT id,payload FROM training_items WHERE user_id=${id} AND kind='workout' AND (payload->>'routineId')::uuid=ANY(${rIds}::uuid[]) AND (payload->>'startedAt')::bigint>=${minMs}`;
   }
   context={routineId:item.id,groupSchedule:group.schedule,groupRoutines,history,today};
  }
 }
 let result;try{result=applyScheduleChange(item.payload,op,context)}catch{return reply({error:'Limite de alterações da agenda.',item},409)}
 if(result.status==='unchanged')return reply({item});
 if(result.status==='conflict')return reply({error:'Horário alterado em outro dispositivo.',item},409);
 const rows=await sql`UPDATE training_items r SET payload=${JSON.stringify(result.payload)}::jsonb,revision=r.revision+1,updated_at=now() WHERE r.user_id=${id} AND r.id=${op.routineId}::uuid AND r.kind='routine' AND r.revision=${item.revision} AND NOT EXISTS(SELECT 1 FROM training_items w WHERE w.user_id=r.user_id AND w.kind='workout' AND (w.id=${workoutId}::uuid OR w.payload->>'occurrenceKey'=${key})) RETURNING id,kind,payload,revision,updated_at`;
 if(rows.length)return reply({item:rows[0]});
 const [completed]=await sql`SELECT id FROM training_items WHERE user_id=${id} AND kind='workout' AND (id=${workoutId}::uuid OR payload->>'occurrenceKey'=${key}) LIMIT 1`;
 if(completed)return reply({error:'Treino já realizado.',item},409);
 }
 return reply({error:'Tente novamente.'},503);
 }catch(e){if(e?.constraint==='bulbulks_agenda_unique'||e?.code==='23505')return reply({error:'Este horário já está ocupado por outro treino.'},409);return reply({error:'Não foi possível sincronizar o horário.'},500)}
}
