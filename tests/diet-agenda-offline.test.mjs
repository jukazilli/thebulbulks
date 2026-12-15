import test from 'node:test';import assert from 'node:assert/strict';
import {resolveMealSchedule,sortDietMeals,weightContext} from '../lib/diet-agenda.mjs';
import {projectDietCompletion,classifyDietSync} from '../lib/diet-offline.mjs';
import {atTime,dateFromKey} from '../lib/agenda.mjs';
import {mutationSchema,planSchema} from '../lib/diet-contracts.mjs';
const day='2026-12-09',trainingId='00000000-0000-4000-8000-000000000001',mealId='00000000-0000-4000-8000-000000000002',operationId='00000000-0000-4000-8000-000000000003';
const training={id:trainingId,payload:{name:'HYROX',days:[dateFromKey(day).getDay()],time:'12:00',plannedMinutes:60,scheduleExceptions:[]}};
const meal={id:mealId,position:0,schedule_type:'after_workout',training_id:trainingId,offset_seconds:900};
const now=atTime(day,'08:00');
test('relative meals use scheduled start and duration and actual completed timestamps',()=>{assert.equal(resolveMealSchedule(meal,day,[training],[],null,now).time,'13:15:00');assert.equal(resolveMealSchedule({...meal,schedule_type:'before_workout'},day,[training],[],null,now).time,'11:45:00');const w={id:'workout',payload:{routineId:trainingId,startedAt:atTime(day,'12:05'),endedAt:atTime(day,'13:20')}};assert.equal(resolveMealSchedule(meal,day,[training],[w],null,now).time,'13:35:00');assert.equal(resolveMealSchedule(meal,day,[training],[w],null,now).state,'actual')});
test('rescheduling, cancellation and unknown duration are respected',()=>{const moved={...training,payload:{...training.payload,scheduleExceptions:[{originalDate:day,date:day,time:'14:00',cancelled:false}]}};assert.equal(resolveMealSchedule(meal,day,[moved],[],null,now).time,'15:15:00');assert.equal(resolveMealSchedule(meal,day,[{...moved,payload:{...moved.payload,scheduleExceptions:[{originalDate:day,date:day,time:'14:00',cancelled:true}]}}],[],null,now).time,null);assert.equal(resolveMealSchedule(meal,day,[{...training,payload:{...training.payload,plannedMinutes:null}}],[],null,now).time,null);assert.equal(resolveMealSchedule({...meal,offset_seconds:86400},day,[training],[],null,now).time,null)});
test('fixed seconds are preserved, flexible meals sort after timed meals',()=>{const fixed={id:'fixed',position:2,schedule_type:'fixed',meal_time:'07:00:30'},flex={id:'flex',position:1,schedule_type:'flexible',schedule_note:'Após o treino'};assert.equal(resolveMealSchedule(fixed,day).label,'07:00:30');assert.deepEqual(sortDietMeals([meal,flex,fixed],day,[training],[],null,now).map(m=>m.id),['fixed',mealId,'flex'])});
test('weight context never uses a future measurement or guesses missing data',()=>{const weights=[{measured_at:'2026-12-10T03:00:00Z',weight_grams:90000},{measured_at:'2026-12-10T01:00:00Z',weight_grams:89000}];assert.deepEqual(weightContext(weights,day,'America/Sao_Paulo'),{grams:89000,date:day});assert.equal(weightContext(weights,'2026-12-08','America/Sao_Paulo'),null)});
test('pending confirmations project once; blocked or other dates do not overwrite',()=>{const s={day,logs:[{meal_id:mealId,log_date:day,completed:false,sync_revision:operationId}]};const op={mealId,date:day,completed:true,state:'pending',baseRevision:operationId};assert.equal(projectDietCompletion(s,[op]).logs.length,1);assert.equal(projectDietCompletion(s,[op]).logs[0].completed,true);assert.equal(s.logs[0].completed,false);assert.equal(projectDietCompletion(s,[{...op,state:'blocked'}]).logs[0].completed,false);assert.equal(projectDietCompletion(s,[{...op,date:'2026-12-08'}]).logs[0].completed,false);assert.equal(classifyDietSync(409),'blocked');assert.equal(classifyDietSync(401),'retry');assert.equal(classifyDietSync(503),'retry')});
test('offline sync and relative schedules enforce typed paired fields',()=>{const base={action:'complete',mealId,date:day,completed:true};assert.equal(mutationSchema.safeParse({...base,operationId,baseRevision:null}).success,true);assert.equal(mutationSchema.safeParse({...base,operationId}).success,false);assert.equal(mutationSchema.safeParse({...base,completed:'true'}).success,false);const p={planId:trainingId,versionId:operationId,name:'Teste',effectiveFrom:day,weekdays:[3],meals:[{name:'Pós-treino',schedule:{type:'after_workout',trainingId,offsetSeconds:900},items:[{foodId:mealId,quantity:100,unit:'g'}]}]};assert.equal(planSchema.safeParse(p).success,true);assert.equal(planSchema.safeParse({...p,meals:[{...p.meals[0],schedule:{type:'after_workout',trainingId,offsetSeconds:'00:15:00'}}]}).success,false)});

test('meal linked by routine_group_id follows any workout in a cyclic routine',()=>{
 const groupId='00000000-0000-4000-8000-000000000099',idA='00000000-0000-4000-8000-000000000011',idB='00000000-0000-4000-8000-000000000012';
 const groupSchedule={mode:'cycle',advanceMode:'calendar',days:[1,2,3,4,5],time:'12:00',plannedMinutes:60,startDate:'2026-12-07',endDate:null,sequence:[idA,idB]};
 const cyclicRoutines=[
  {id:idA,groupSchedule,payload:{groupId,name:'Treino A',days:[],time:'12:00',plannedMinutes:60,scheduleExceptions:[]}},
  {id:idB,groupSchedule,payload:{groupId,name:'Treino B',days:[],time:'12:00',plannedMinutes:60,scheduleExceptions:[]}}
 ];
 const groupMeal={id:mealId,position:0,schedule_type:'before_workout',routine_group_id:groupId,offset_seconds:1800};
 const mon=resolveMealSchedule(groupMeal,'2026-12-07',cyclicRoutines,[],null,atTime('2026-12-07','08:00'));
 const tue=resolveMealSchedule(groupMeal,'2026-12-08',cyclicRoutines,[],null,atTime('2026-12-08','08:00'));
 assert.equal(mon.time,'11:30:00');assert.equal(mon.trainingName,'Treino A');
 assert.equal(tue.time,'11:30:00');assert.equal(tue.trainingName,'Treino B');
 assert.equal(planSchema.safeParse({planId:trainingId,versionId:operationId,name:'Ciclo',effectiveFrom:day,weekdays:[1,2,3,4,5],meals:[{name:'Pré',schedule:{type:'before_workout',routineGroupId:groupId,offsetSeconds:1800},items:[{foodId:mealId,quantity:100,unit:'g'}]}]}).success,true);
 assert.equal(planSchema.safeParse({planId:trainingId,versionId:operationId,name:'Inválido',effectiveFrom:day,weekdays:[1],meals:[{name:'Ambos',schedule:{type:'before_workout',trainingId,routineGroupId:groupId,offsetSeconds:900},items:[{foodId:mealId,quantity:100,unit:'g'}]}]}).success,false);
});
