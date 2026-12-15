import {z} from 'zod';import {createHash,randomUUID} from 'node:crypto';import {types,modalities,stats,validMetrics,normalizeName} from '../lib/model.mjs';import {isValidDateKey,addDaysCivil,sortWeekdaysMondayFirst} from '../lib/cycle-schedule.mjs';
const positiveReps=z.string().regex(/^\d{1,4}(-\d{1,4})?$/).refine(v=>{const [a,b]=v.split('-').map(Number);return a>0&&(b===undefined||b>=a&&b<=9999)});
export const seriesSchema=z.object({quantidade:z.number().int().min(1).max(40).default(1),kg:z.number().finite().min(0).max(2000).optional(),reps:positiveReps.optional(),seconds:z.number().int().min(1).max(359999).optional(),distance:z.number().finite().positive().max(100000).optional()}).strict();
export const exerciseSchema=z.object({nome:z.string().trim().min(1).max(100),descricao:z.string().trim().max(500).optional(),tipo:z.enum(Object.keys(types)),unidade:z.enum(['m','km']).default('m'),descanso_segundos:z.number().int().min(0).max(1800),series:z.array(seriesSchema).min(1).max(40)}).strict().superRefine((v,ctx)=>{if(v.series.reduce((s,x)=>s+x.quantidade,0)>40)ctx.addIssue({code:'custom',message:'Máximo de 40 séries por exercício'});for(const s of v.series)for(const k of Object.keys(s))if(k!=='quantidade'&&!types[v.tipo].fields.includes(k))ctx.addIssue({code:'custom',message:'Métrica incompatível: '+k+' em '+v.nome})});
export const routineSchema=z.object({nome:z.string().trim().min(1).max(100),rotina_id:z.string().uuid().optional().describe('ID de rotina existente da mesma modalidade. Prefira informar o ID para adicionar treinos à rotina correta. Sem ID, nomes padronizados são agrupados em Musculação, HYROX manhã ou HYROX meio-dia; outros nomes criam rotina própria.'),modalidade:z.enum(modalities),dias:z.array(z.number().int().min(0).max(6)).max(7).default([]),horario:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default('12:00'),duracao_min:z.number().int().min(1).max(1440).optional(),exercicios:z.array(exerciseSchema).max(50)}).strict().refine(v=>v.modalidade==='Boxer'?v.exercicios.length===0:v.exercicios.length>0,{message:'Boxer não tem exercícios; demais modalidades precisam de exercícios'});

export const cycleProposalSchema=z.object({
 nome:z.string().trim().min(1).max(100),
 modalidade:z.enum(modalities),
 modo:z.enum(['cycle','weekly_cycles']),
 avanco:z.enum(['completion','calendar']).default('completion'),
 dias:z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
 horario:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default('12:00'),
 duracao_min:z.number().int().min(1).max(1440).optional(),
 inicio:z.string().refine(isValidDateKey,'Data inicial inválida'),
 fim:z.string().refine(isValidDateKey,'Data final inválida').optional(),
 semanas:z.number().int().min(1).max(104).optional(),
 ordem:z.array(z.string().trim().min(1)).max(20).optional(),
 ciclos_semanais:z.array(z.record(z.enum(['0','1','2','3','4','5','6']),z.string().trim().min(1))).min(1).max(12).optional()
}).strict().superRefine((v,ctx)=>{
 if(v.fim&&v.fim<v.inicio)ctx.addIssue({code:'custom',message:'Data final deve ser maior ou igual à inicial'});
 if(v.modo==='cycle'&&(!v.dias||!v.dias.length))ctx.addIssue({code:'custom',message:'Informe dias para modo cycle'});
 if(v.modo==='weekly_cycles'&&(!v.ciclos_semanais||!v.ciclos_semanais.length))ctx.addIssue({code:'custom',message:'Informe ciclos_semanais para modo weekly_cycles'});
});

export function prepareRoutines(routines){return routines.map(r=>({id:randomUUID(),kind:'routine',revision:0,payload:{name:r.nome,modality:r.modalidade,...(r.rotina_id?{groupId:r.rotina_id}:{}),...(r.duracao_min?{plannedMinutes:r.duracao_min}:{}),days:[...new Set(r.dias)].sort((a,b)=>a-b),time:r.horario,exercises:r.exercicios.map(e=>({id:randomUUID(),name:e.nome,...(e.descricao?{description:e.descricao}:{}),type:e.tipo,unit:e.unidade,rest:e.descanso_segundos,sets:e.series.flatMap(({quantidade,...target})=>Array.from({length:quantidade},()=>({id:randomUUID(),target,values:{},done:false}))) }))}}))}

function resolveToken(routines,token){
 const norm=normalizeName(token);
 const exact=routines.find(r=>normalizeName(r.payload.name)===norm);
 if(exact)return exact.id;
 if(/^\d+$/.test(token)){
  const idx=Number(token);
  if(routines[idx])return routines[idx].id;
 }
 const matches=routines.filter(r=>{
  const n=normalizeName(r.payload.name);
  return n==='treino '+norm||n.startsWith('treino '+norm+' ')||n.startsWith(norm+' ')||n.endsWith(' '+norm);
 });
 if(matches.length===1)return matches[0].id;
 throw Error('Dados da ficha incompatíveis.');
}

export function prepareProposal(input){
 if(Array.isArray(input))return prepareRoutines(input);
 const {fichas,rotina,arquivar_rotinas_ids}=input;
 const archiveGroupIds=[...new Set(arquivar_rotinas_ids||[])];
 if(!rotina&&!archiveGroupIds.length)return prepareRoutines(fichas);
 const routines=prepareRoutines(fichas);
 let group=null;
 if(rotina){
  if(routines.some(r=>r.payload.modality!==rotina.modalidade))throw Error('Dados da ficha incompatíveis.');
  const groupId=randomUUID();
  for(const r of routines){
   r.payload.groupId=groupId;
   r.payload.days=[];
   r.payload.time=rotina.horario;
   if(rotina.duracao_min&&!r.payload.plannedMinutes)r.payload.plannedMinutes=rotina.duracao_min;
  }
  const endDate=rotina.fim??(rotina.semanas?addDaysCivil(rotina.inicio,rotina.semanas*7-1):null);
  let schedule;
  if(rotina.modo==='cycle'){
   const sequence=rotina.ordem?.length?rotina.ordem.map(t=>resolveToken(routines,t)):routines.map(r=>r.id);
   schedule={mode:'cycle',advanceMode:rotina.avanco||'completion',days:sortWeekdaysMondayFirst(rotina.dias),time:rotina.horario,...(rotina.duracao_min?{plannedMinutes:rotina.duracao_min}:{}),startDate:rotina.inicio,...(endDate?{endDate}:{}),sequence};
  }else{
   const weeks=rotina.ciclos_semanais.map(wk=>Object.fromEntries(Object.entries(wk).map(([d,t])=>[d,resolveToken(routines,t)])));
   schedule={mode:'weekly_cycles',advanceMode:rotina.avanco||'completion',time:rotina.horario,...(rotina.duracao_min?{plannedMinutes:rotina.duracao_min}:{}),startDate:rotina.inicio,...(endDate?{endDate}:{}),weeks};
  }
  group={id:groupId,kind:'group',revision:0,payload:{name:rotina.nome,modality:rotina.modalidade,archived:false,deleted:false,schedule}};
 }
 return {version:2,group,archiveGroupIds,routines};
}

function canonical(v){if(Array.isArray(v))return v.map(canonical);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));return v}
export function proposalHash(input){
 if(Array.isArray(input))return createHash('sha256').update(JSON.stringify(canonical(input.map(r=>({...r,dias:[...new Set(r.dias)].sort((a,b)=>a-b)}))))).digest('hex');
 if(!input.rotina&&!(input.arquivar_rotinas_ids?.length))return proposalHash(input.fichas);
 const norm={fichas:input.fichas.map(r=>({...r,dias:[...new Set(r.dias)].sort((a,b)=>a-b)})),...(input.rotina?{rotina:{...input.rotina,...(input.rotina.dias?{dias:sortWeekdaysMondayFirst(input.rotina.dias)}:{})}}:{}),...(input.arquivar_rotinas_ids?.length?{arquivar_rotinas_ids:[...new Set(input.arquivar_rotinas_ids)].sort()}:{})};
 return createHash('sha256').update(JSON.stringify(canonical(norm))).digest('hex');
}
export function summarize(rows){const modalities={},exercises=new Map();let seconds=0,sets=0,volume=0;for(const {payload:p} of rows){const dur=Math.max(0,Math.floor((p.endedAt-p.startedAt)/1000)||0),s=stats(p.exercises);seconds+=dur;sets+=s.done;volume+=s.volume;const m=modalities[p.modality]||{sessoes:0,segundos:0,series:0,volume_kg:0};m.sessoes++;m.segundos+=dur;m.series+=s.done;m.volume_kg+=s.volume;modalities[p.modality]=m;for(const e of p.exercises){const k=normalizeName(e.name)+'|'+e.type;const a=exercises.get(k)||{nome:e.name,tipo:e.type,series:0,volume_kg:0,distancia_m:0,segundos:0,maior_carga_kg:null};for(const st of e.sets){if(!st.done||!validMetrics(e.type,st.values))continue;const v=st.values;a.series++;if(e.type==='weight'){a.volume_kg+=v.kg*v.reps;a.maior_carga_kg=Math.max(a.maior_carga_kg??0,v.kg)}if(types[e.type].fields.includes('distance'))a.distancia_m+=v.distance*(e.unit==='km'?1000:1);if(types[e.type].fields.includes('seconds'))a.segundos+=v.seconds}exercises.set(k,a)}}return {sessoes:rows.length,segundos:seconds,series_concluidas:sets,volume_kg:Math.round(volume*100)/100,por_modalidade:modalities,por_exercicio:[...exercises.values()].filter(x=>x.series>0),nota:'Somente sessões e séries registradas; volume kg×reps de exercícios convencionais, distâncias por exercício. Boxer só é contabilizado quando confirmado como realizado; confirmação manual não informa duração.'}}
