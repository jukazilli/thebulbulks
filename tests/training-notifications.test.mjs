import test from 'node:test';import assert from 'node:assert/strict';import {trainingOccurrences,trainingCompleted} from '../lib/training-notification.mjs';import {civilDate,civilTimeToEpoch} from '../lib/weight-recurrence.mjs';
const timezone='America/Sao_Paulo',from=Date.parse('2026-12-07T00:00:00-03:00'),to=Date.parse('2026-12-09T23:59:59-03:00');
const base={id:'r1',days:[1,3],time:'07:00',exceptions:[]};
test('treinos seguem a agenda e o fuso horário',()=>{const rows=trainingOccurrences([base],timezone,from,to);assert.deepEqual(rows.map(x=>x.key),['r1:2026-12-07','r1:2026-12-09']);assert.equal(new Date(rows[0].due).toISOString(),'2026-12-07T10:00:00.000Z')});
test('remarcações e cancelamentos não notificam horários antigos',()=>{const rows=trainingOccurrences([{...base,exceptions:[{originalDate:'2026-12-07',date:'2026-12-08',time:'12:00',cancelled:false},{originalDate:'2026-12-09',date:'2026-12-09',time:'07:00',cancelled:true}]}],timezone,from,to);assert.equal(rows.length,1);assert.equal(rows[0].key,'r1:2026-12-07');assert.equal(new Date(rows[0].due).toISOString(),'2026-12-08T15:00:00.000Z')});
test('treinos concluídos são suprimidos por ocorrência e histórico compatível',()=>{const row=trainingOccurrences([base],timezone,from,to)[0];assert.equal(trainingCompleted(row,[{occurrence_key:row.key}],timezone),true);assert.equal(trainingCompleted(row,[{routine_id:'r1',started_at:'2026-12-07T10:20:00Z'}],timezone),true);assert.equal(trainingCompleted(row,[{routine_id:'r1',started_at:'2026-12-08T10:20:00Z'}],timezone),false)});
test('limites do dia civil e horário de verão',()=>{assert.equal(civilDate(Date.parse('2026-12-08T01:00:00Z'),timezone),'2026-12-07');assert.equal(new Date(civilTimeToEpoch('2026-11-01','01:30','America/New_York')).toISOString(),'2026-11-01T05:30:00.000Z')});

test('rotina cíclica notifica o treino correto conforme fila de conclusão',()=>{
 const group_schedule={mode:'cycle',advanceMode:'completion',days:[1,2,3],time:'12:00',startDate:'2026-12-07',endDate:null,sequence:['rA','rB','rC']};
 const cyclicRoutines=[
  {id:'rA',group_id:'g1',group_schedule,days:[],time:'12:00',exceptions:[]},
  {id:'rB',group_id:'g1',group_schedule,days:[],time:'12:00',exceptions:[]},
  {id:'rC',group_id:'g1',group_schedule,days:[],time:'12:00',exceptions:[]}
 ];
 // Completed rA on Mon Dec 7, missed Tue Dec 8 -> Wed Dec 9 notifies rB!
 const workouts=[{routine_id:'rA',occurrence_key:'rA:2026-12-07',started_at:'2026-12-07T15:05:00Z'}];
 const wedFrom=Date.parse('2026-12-09T00:00:00-03:00'),wedTo=Date.parse('2026-12-09T23:59:59-03:00');
 const rows=trainingOccurrences(cyclicRoutines,timezone,wedFrom,wedTo,workouts,wedFrom);
 assert.equal(rows.length,1);
 assert.equal(rows[0].routineId,'rB');
 assert.equal(rows[0].key,'rB:2026-12-09');
});
