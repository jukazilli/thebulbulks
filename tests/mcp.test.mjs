import {test} from 'node:test';import assert from 'node:assert/strict';import {routineSchema,cycleProposalSchema,prepareRoutines,prepareProposal,proposalHash,summarize} from '../mcp/model.mjs';
import {itemInput,groupInput} from '../lib/schema.js';
const raw={nome:'HYROX A',modalidade:'HYROX',dias:[2,4],horario:'12:00',exercicios:[{nome:'Corrida',tipo:'distance_time',unidade:'km',descanso_segundos:0,series:[{quantidade:1,distance:1.2,seconds:480}]},{nome:'Farmer carry',tipo:'weight_distance',unidade:'m',descanso_segundos:60,series:[{quantidade:2,kg:10,distance:20}]}]};
test('preserves order, metric types, targets and repetitions',()=>{const r=routineSchema.parse(raw),[p]=prepareRoutines([r]);assert.equal(p.payload.exercises[0].sets[0].target.distance,1.2);assert.equal(p.payload.exercises[1].sets.length,2);assert.equal(p.payload.exercises[1].sets[0].done,false);assert.deepEqual(p.payload.exercises[1].sets[0].values,{})});
test('reject incompatible units and metrics, Boxer exercises, zero reps',()=>{assert.equal(routineSchema.safeParse({...raw,modalidade:'Boxer'}).success,false);assert.equal(routineSchema.safeParse({...raw,exercicios:[{...raw.exercicios[0],series:[{kg:10}]}]}).success,false)});
test('proposal hash stable across property and day order',()=>{const r=routineSchema.parse(raw);assert.equal(proposalHash([r]),proposalHash([{...r,dias:[4,2]}]))});
test('reports actual completed sets and converts distances',()=>{const [r]=prepareRoutines([routineSchema.parse(raw)]);const p=r.payload;p.startedAt=1000;p.endedAt=601000;p.exercises[0].sets[0]={...p.exercises[0].sets[0],done:true,values:{distance:1.2,seconds:480}};const a=summarize([{payload:p}]);assert.equal(a.sessoes,1);assert.equal(a.series_concluidas,1);assert.equal(a.por_exercicio[0].distancia_m,1200);assert.equal(a.volume_kg,0);assert.equal(a.segundos,600)});

test('cyclic MCP proposal supports description, 26-week cycle, weekly_cycles and archiveGroupIds',()=>{
 const fichas=[
  {nome:'Treino A',modalidade:'Musculação',exercicios:[{nome:'Supino reto',tipo:'weight',descanso_segundos:120,series:[{quantidade:3,reps:'6-10'}]}]},
  {nome:'Treino B',modalidade:'Musculação',exercicios:[{nome:'Agachamento',tipo:'weight',descanso_segundos:120,series:[{quantidade:3,reps:'6-10'}]}]},
  {nome:'Treino C',modalidade:'Musculação',exercicios:[{nome:'Puxada frontal',tipo:'weight',descanso_segundos:90,series:[{quantidade:3,reps:'8-10'}]}]},
  {nome:'Treino D',modalidade:'Musculação',exercicios:[{nome:'Pallof press na polia',descricao:'12 por lado',tipo:'weight',descanso_segundos:60,series:[{quantidade:2,reps:'12'}]}]}
 ].map(f=>routineSchema.parse(f));
 const oldId='99999999-9999-4999-8999-999999999999';
 const rotina=cycleProposalSchema.parse({nome:'ABCD Nicolas',modalidade:'Musculação',modo:'cycle',avanco:'completion',dias:[1,2,3,4,5],horario:'12:00',duracao_min:60,inicio:'2026-12-21',semanas:26,ordem:['A','B','C','D']});
 const prop=prepareProposal({fichas,rotina,arquivar_rotinas_ids:[oldId]});
 assert.equal(prop.version,2);
 assert.deepEqual(prop.archiveGroupIds,[oldId]);
 assert.equal(groupInput.safeParse(prop.group).success,true);
 assert.equal(prop.group.payload.schedule.endDate,'2027-06-20');
 assert.equal(prop.group.payload.schedule.sequence.length,4);
 assert.equal(prop.routines[3].payload.exercises[0].description,'12 por lado');
 for(const r of prop.routines){
  assert.equal(r.payload.groupId,prop.group.id);
  assert.deepEqual(r.payload.days,[]);
  assert.equal(itemInput.safeParse(r).success,true);
 }
 // Legacy v1 proposal stays an array
 assert.equal(Array.isArray(prepareProposal({fichas:[routineSchema.parse(raw)]})),true);
});
