import 'server-only';import {neon} from '@neondatabase/serverless';import {randomUUID} from 'node:crypto';import {prepareProposal,proposalHash} from './model.mjs';import {itemInput,groupInput} from '../lib/schema';
export const base='https://thebulbulks.vercel.app';export const resource=base+'/mcp';
const sql=()=>neon(process.env.DATABASE_URL);
export async function permissions(uid){const db=sql();const [p]=await db`SELECT read_enabled,propose_enabled,granted_at FROM mcp_permissions WHERE user_id=${uid}`;return p||{read_enabled:false,propose_enabled:false,granted_at:null}}
export async function setPermissions(uid,read,propose){const db=sql();const [p]=await db`INSERT INTO mcp_permissions(user_id,read_enabled,propose_enabled) VALUES(${uid},${read},${propose}) ON CONFLICT(user_id) DO UPDATE SET read_enabled=excluded.read_enabled,propose_enabled=excluded.propose_enabled,updated_at=now(),granted_at=CASE WHEN mcp_permissions.read_enabled=false AND excluded.read_enabled THEN now() ELSE mcp_permissions.granted_at END RETURNING read_enabled,propose_enabled,granted_at`;return p}
export async function groups(uid){const db=sql();return db`SELECT id,name,modality,schedule,revision FROM routine_groups WHERE user_id=${uid} AND NOT deleted AND NOT archived ORDER BY name LIMIT 100`}
export async function routines(uid){const db=sql();return db`SELECT t.id,t.revision,t.payload,g.name AS group_name,g.schedule AS group_schedule FROM training_items t JOIN routine_groups g ON g.user_id=t.user_id AND g.id=(t.payload->>'groupId')::uuid WHERE t.user_id=${uid} AND t.kind='routine' AND NOT g.deleted AND NOT g.archived AND NOT coalesce((t.payload->>'archived')::boolean,false) ORDER BY t.updated_at DESC LIMIT 200`}
export async function routine(uid,id){const db=sql();const [r]=await db`SELECT t.id,t.revision,t.payload,g.name AS group_name,g.schedule AS group_schedule FROM training_items t JOIN routine_groups g ON g.user_id=t.user_id AND g.id=(t.payload->>'groupId')::uuid WHERE t.user_id=${uid} AND t.id=${id}::uuid AND t.kind='routine' AND NOT g.deleted`;return r||null}
export async function workouts(uid,from,to,limit,offset=0){const db=sql();return db`SELECT id,payload FROM training_items WHERE user_id=${uid} AND kind='workout' AND (payload->>'endedAt')::bigint>=${from} AND (payload->>'endedAt')::bigint<${to} ORDER BY (payload->>'endedAt')::bigint DESC,id LIMIT ${limit} OFFSET ${offset}`}
export async function measurements(uid,from=null,to=null,part=null,limit=200){const db=sql();return db`SELECT id,part,side,value_mm,measured_at,note FROM body_measurements WHERE user_id=${uid} AND (${part}::text IS NULL OR part=${part}) AND (${from}::timestamptz IS NULL OR measured_at>=${from}::timestamptz) AND (${to}::timestamptz IS NULL OR measured_at<${to}::timestamptz) ORDER BY measured_at DESC,id DESC LIMIT ${limit}`}
export function proposalView(p){
 if(!p)return null;
 const isV2=!Array.isArray(p.payload)&&p.payload?.version===2;
 const rawRoutines=isV2?(p.payload.routines||[]):(p.payload||[]);
 const fichas=rawRoutines.map(x=>({id:x.id,nome:x.payload.name,rotina_id:x.payload.groupId??null,modalidade:x.payload.modality,dias:x.payload.days,horario:x.payload.time,exercicios:x.payload.exercises}));
 return {
  id:p.id,
  status:p.status==='pending'&&new Date(p.expires_at)<=new Date()?'expired':p.status,
  criado_em:p.created_at,
  expira_em:p.expires_at,
  fichas,
  rotinas:fichas,
  ...(isV2&&p.payload.group?{rotina_ciclo:{id:p.payload.group.id,nome:p.payload.group.payload.name,modalidade:p.payload.group.payload.modality,schedule:p.payload.group.payload.schedule}}:{}),
  ...(isV2&&p.payload.archiveGroupIds?.length?{arquivar_rotinas_ids:p.payload.archiveGroupIds}:{}),
  revisar_url:base+'/integracoes?proposta='+p.id
 };
}
export async function prepare(uid,input){
 const db=sql(),payload=prepareProposal(input);
 const isV2=!Array.isArray(payload)&&payload?.version===2;
 const routineList=isV2?payload.routines:payload;
 for(const i of routineList){if(!itemInput.safeParse(i).success)throw Error('Dados da ficha incompatíveis.')}
 if(isV2&&payload.group&&!groupInput.safeParse(payload.group).success)throw Error('Dados da ficha incompatíveis.');
 const newGroupId=isV2?payload.group?.id:null;
 const selected=routineList.filter(x=>x.payload.groupId&&x.payload.groupId!==newGroupId);
 if(selected.length){const gs=await db`SELECT id,modality FROM routine_groups WHERE user_id=${uid} AND NOT archived AND NOT deleted`;if(selected.some(x=>!gs.some(g=>g.id===x.payload.groupId&&g.modality===x.payload.modality)))throw Error('Rotina indisponível.')}
 if(isV2&&payload.archiveGroupIds?.length){
  const found=await db`SELECT id FROM routine_groups WHERE user_id=${uid} AND NOT deleted AND id=ANY(${payload.archiveGroupIds}::uuid[])`;
  if(found.length!==payload.archiveGroupIds.length)throw Error('Rotina indisponível.');
 }
 const hash=proposalHash(input),id=randomUUID();
 const [p]=await db`INSERT INTO mcp_proposals(user_id,id,request_hash,payload) VALUES(${uid},${id}::uuid,${hash},${JSON.stringify(payload)}::jsonb) ON CONFLICT(user_id,request_hash) DO UPDATE SET request_hash=excluded.request_hash RETURNING id,status,payload,created_at,expires_at`;
 return proposalView(p);
}
export async function getProposal(uid,id){const db=sql();const [p]=await db`SELECT id,status,payload,created_at,expires_at FROM mcp_proposals WHERE user_id=${uid} AND id=${id}::uuid`;return proposalView(p)}
export async function proposals(uid){const db=sql();const p=await db`SELECT id,status,payload,created_at,expires_at FROM mcp_proposals WHERE user_id=${uid} ORDER BY created_at DESC LIMIT 50`;return p.map(proposalView)}
export async function approve(uid,id){
 const db=sql();
 const [existing]=await db`SELECT payload FROM mcp_proposals WHERE user_id=${uid} AND id=${id}::uuid AND status='pending' AND expires_at>now()`;
 if(!existing)return 0;
 const isV2=!Array.isArray(existing.payload)&&existing.payload?.version===2;
 if(!isV2){
  const [r]=await db`WITH claimed AS (UPDATE mcp_proposals p SET status='applied',applied_at=now() WHERE p.user_id=${uid} AND p.id=${id}::uuid AND p.status='pending' AND p.expires_at>now() AND EXISTS(SELECT 1 FROM mcp_permissions m WHERE m.user_id=p.user_id AND m.propose_enabled AND m.read_enabled) RETURNING p.payload), created AS (INSERT INTO training_items(user_id,id,kind,payload,revision) SELECT ${uid},(x->>'id')::uuid,'routine',x->'payload',1 FROM claimed CROSS JOIN LATERAL jsonb_array_elements(claimed.payload) x RETURNING id,payload,revision), versions AS (INSERT INTO routine_versions(user_id,routine_id,revision,payload) SELECT ${uid},id,revision,payload FROM created RETURNING routine_id), audit AS (INSERT INTO mcp_audit(user_id,action,proposal_id) SELECT ${uid},'import',${id}::uuid FROM claimed RETURNING id) SELECT (SELECT count(*)::int FROM created) AS created`;
  return r.created;
 }
 const payload=existing.payload,archiveIds=payload.archiveGroupIds||[],group=payload.group,routinesList=payload.routines||[];
 const statements=[db`SELECT pg_advisory_xact_lock(hashtextextended(${uid},81009))`];
 if(archiveIds.length){
  statements.push(db`UPDATE routine_groups SET archived=true,revision=revision+1,updated_at=now() WHERE user_id=${uid} AND NOT deleted AND id=ANY(${archiveIds}::uuid[]) AND EXISTS(SELECT 1 FROM mcp_proposals p JOIN mcp_permissions m ON m.user_id=p.user_id WHERE p.user_id=${uid} AND p.id=${id}::uuid AND p.status='pending' AND p.expires_at>now() AND m.propose_enabled AND m.read_enabled)`);
 }
 if(group){
  const scheduleJson=group.payload.schedule?JSON.stringify(group.payload.schedule):null;
  statements.push(db`INSERT INTO routine_groups(user_id,id,name,modality,archived,deleted,schedule) SELECT ${uid},${group.id}::uuid,${group.payload.name},${group.payload.modality},false,false,${scheduleJson}::jsonb WHERE EXISTS(SELECT 1 FROM mcp_proposals p JOIN mcp_permissions m ON m.user_id=p.user_id WHERE p.user_id=${uid} AND p.id=${id}::uuid AND p.status='pending' AND p.expires_at>now() AND m.propose_enabled AND m.read_enabled) ON CONFLICT DO NOTHING`);
 }
 statements.push(db`WITH inserted AS (INSERT INTO training_items(user_id,id,kind,payload,revision) SELECT ${uid},(x->>'id')::uuid,'routine',x->'payload',1 FROM jsonb_array_elements(${JSON.stringify(routinesList)}::jsonb) x WHERE EXISTS(SELECT 1 FROM mcp_proposals p JOIN mcp_permissions m ON m.user_id=p.user_id WHERE p.user_id=${uid} AND p.id=${id}::uuid AND p.status='pending' AND p.expires_at>now() AND m.propose_enabled AND m.read_enabled) RETURNING id,payload,revision) INSERT INTO routine_versions(user_id,routine_id,revision,payload) SELECT ${uid},id,revision,payload FROM inserted`);
 statements.push(db`WITH claimed AS (UPDATE mcp_proposals p SET status='applied',applied_at=now() WHERE p.user_id=${uid} AND p.id=${id}::uuid AND p.status='pending' AND p.expires_at>now() AND EXISTS(SELECT 1 FROM mcp_permissions m WHERE m.user_id=p.user_id AND m.propose_enabled AND m.read_enabled) RETURNING id), audit AS (INSERT INTO mcp_audit(user_id,action,proposal_id) SELECT ${uid},'import',id FROM claimed RETURNING proposal_id) SELECT count(*)::int AS claimed FROM claimed`);
 const results=await db.transaction(statements);
 const claimedCount=results[results.length-1]?.[0]?.claimed||0;
 return claimedCount?routinesList.length:0;
}
export async function reject(uid,id){const db=sql();const [r]=await db`UPDATE mcp_proposals SET status='rejected' WHERE user_id=${uid} AND id=${id}::uuid AND status='pending' RETURNING id`;return !!r}
