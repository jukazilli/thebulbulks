import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveCycleDay,
  appendCycleAdjustment,
  undoCycleAdjustment,
  addDaysCivil
} from '../lib/cycle-schedule.mjs';
import {
  projectDay,
  timeline,
  agendaActions,
  occurrenceSlot,
  applyScheduleChange,
  atTime
} from '../lib/agenda.mjs';
import {activeTraining} from '../lib/routine-groups.mjs';

const gId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const idA='11111111-1111-4111-8111-111111111111';
const idB='22222222-2222-4222-8222-222222222222';
const idC='33333333-3333-4333-8333-333333333333';
const idD='44444444-4444-4444-8444-444444444444';

const mkRoutine=(id,name)=>({
  id,
  kind:'routine',
  revision:1,
  payload:{groupId:gId,name,modality:'Musculação',days:[],time:'12:00',plannedMinutes:60,exercises:[]}
});
const routines=[mkRoutine(idA,'Treino A'),mkRoutine(idB,'Treino B'),mkRoutine(idC,'Treino C'),mkRoutine(idD,'Treino D')];

test('mode cycle + calendar rotates ABCDA -> BCDAB -> CDABC -> DABCD across 26 weeks',()=>{
  const startDate='2026-12-21';
  const endDate=addDaysCivil(startDate,26*7-1);
  const schedule={
    mode:'cycle',
    advanceMode:'calendar',
    days:[1,2,3,4,5],
    time:'12:00',
    plannedMinutes:60,
    startDate,
    endDate,
    sequence:[idA,idB,idC,idD]
  };
  const weekLetters=(monday)=>{
    const out=[];
    for(let i=0;i<7;i++){
      const day=addDaysCivil(monday,i);
      const slot=resolveCycleDay({schedule,groupRoutines:routines,day});
      out.push(slot?slot.routine.payload.name.slice(-1):'-');
    }
    return out.join('');
  };
  assert.equal(weekLetters('2026-12-21'),'ABCDA--');
  assert.equal(weekLetters('2026-12-28'),'BCDAB--');
  assert.equal(weekLetters('2027-01-04'),'CDABC--');
  assert.equal(weekLetters('2027-01-11'),'DABCD--');
  assert.equal(weekLetters('2027-01-18'),'ABCDA--');
  // Week 26 still active, week 27 outside endDate
  const lastMonday=addDaysCivil(startDate,25*7);
  assert.equal(resolveCycleDay({schedule,groupRoutines:routines,day:addDaysCivil(lastMonday,4)})?.routine.id,idB);
  assert.equal(resolveCycleDay({schedule,groupRoutines:routines,day:addDaysCivil(endDate,1)}),null);
  assert.equal(resolveCycleDay({schedule,groupRoutines:routines,day:addDaysCivil(startDate,-1)}),null);
});

test('mode weekly_cycles + calendar matches Nicolas 3-week spreadsheet rotation',()=>{
  const startDate='2026-12-21';
  const schedule={
    mode:'weekly_cycles',
    advanceMode:'calendar',
    time:'12:00',
    plannedMinutes:60,
    startDate,
    endDate:addDaysCivil(startDate,26*7-1),
    weeks:[
      {'1':idA,'2':idB,'3':idD,'4':idC,'5':idA},
      {'1':idA,'2':idB,'3':idD,'4':idC,'5':idB},
      {'1':idA,'2':idB,'3':idC,'4':idD,'5':idC}
    ]
  };
  const weekLetters=(monday)=>[0,1,2,3,4,5,6].map(i=>resolveCycleDay({schedule,groupRoutines:routines,day:addDaysCivil(monday,i)})?.routine.payload.name.slice(-1)||'-').join('');
  assert.equal(weekLetters('2026-12-21'),'ABDCA--');
  assert.equal(weekLetters('2026-12-28'),'ABDCB--');
  assert.equal(weekLetters('2027-01-04'),'ABCDC--');
  assert.equal(weekLetters('2027-01-11'),'ABDCA--');
});

test('mode completion preserves missed workout, avoids double-advance on same day, and supports skip/reorder/undo',()=>{
  const startDate='2026-12-21';
  let schedule={
    mode:'cycle',
    advanceMode:'completion',
    days:[1,2,3,4,5],
    time:'12:00',
    plannedMinutes:60,
    startDate,
    endDate:addDaysCivil(startDate,26*7-1),
    sequence:[idA,idB,idC,idD]
  };
  const mkWorkout=(rid,day)=>({
    id:'w-'+day,
    kind:'workout',
    payload:{routineId:rid,occurrenceKey:rid+':'+day,startedAt:atTime(day,'12:05'),endedAt:atTime(day,'13:00'),exercises:[]}
  });

  // Completed A on Mon 21, B on Tue 22, MISSED Wed 23 -> Thu 24 still shows C!
  const history=[mkWorkout(idA,'2026-12-21'),mkWorkout(idB,'2026-12-22')];
  const thuSlot=resolveCycleDay({schedule,groupRoutines:routines,history,day:'2026-12-24',today:'2026-12-24'});
  assert.equal(thuSlot.routine.id,idC);
  assert.equal(resolveCycleDay({schedule,groupRoutines:routines,history,day:'2026-12-25',today:'2026-12-24'}).routine.id,idD);

  // User completes C on Thu 24 -> Thu 24 stays completed as C, Fri 25 remains D (no double advance!)
  const historyWithThu=[...history,mkWorkout(idC,'2026-12-24')];
  const group={id:gId,kind:'group',payload:{name:'ABCD',modality:'Musculação',archived:false,deleted:false,schedule}};
  const active=activeTraining(routines,[group]);
  const thuRows=timeline(active,historyWithThu,null,'2026-12-24',atTime('2026-12-24','15:00'));
  assert.equal(thuRows[0].item.id,idC);
  assert.equal(thuRows[0].status,'completed');
  assert.equal(resolveCycleDay({schedule,groupRoutines:routines,history:historyWithThu,day:'2026-12-25',today:'2026-12-24'}).routine.id,idD);

  // If user skips C on Thu 24 (instead of completing C) -> Thu 24 immediately becomes D, Fri 25 becomes A
  schedule=appendCycleAdjustment(schedule,{id:'adj-1',type:'skip',date:'2026-12-24',createdAt:atTime('2026-12-24','09:00')});
  const afterSkipThu=resolveCycleDay({schedule,groupRoutines:routines,history,day:'2026-12-24',today:'2026-12-24'});
  assert.equal(afterSkipThu.routine.id,idD);
  assert.equal(afterSkipThu.canUndo,true);
  assert.equal(resolveCycleDay({schedule,groupRoutines:routines,history,day:'2026-12-25',today:'2026-12-24'}).routine.id,idA);

  // Undo restores C on Thu 24
  schedule=undoCycleAdjustment(schedule);
  const afterUndo=resolveCycleDay({schedule,groupRoutines:routines,history,day:'2026-12-24',today:'2026-12-24'});
  assert.equal(afterUndo.routine.id,idC);
  assert.equal(afterUndo.canUndo,false);

  // Reorder (set_next to A = stepIndex 0) -> Thu 24 becomes A, Fri 25 becomes B
  schedule=appendCycleAdjustment(schedule,{id:'adj-2',type:'set_next',date:'2026-12-24',stepIndex:0,createdAt:atTime('2026-12-24','09:05')});
  assert.equal(resolveCycleDay({schedule,groupRoutines:routines,history,day:'2026-12-24',today:'2026-12-24'}).routine.id,idA);
  assert.equal(resolveCycleDay({schedule,groupRoutines:routines,history,day:'2026-12-25',today:'2026-12-24'}).routine.id,idB);

  // Once workout A is completed after the adjustment, canUndo becomes false
  const historyAfterReorder=[...history,mkWorkout(idA,'2026-12-24')];
  const afterComplete=resolveCycleDay({schedule,groupRoutines:routines,history:historyAfterReorder,day:'2026-12-25',today:'2026-12-24'});
  assert.equal(afterComplete.routine.id,idB);
  assert.equal(afterComplete.canUndo,false);
});

test('weekly_cycles + completion preserves missed step and agendaActions exposes cycle controls',()=>{
  const startDate='2026-12-21';
  const schedule={
    mode:'weekly_cycles',
    advanceMode:'completion',
    time:'12:00',
    plannedMinutes:60,
    startDate,
    endDate:null,
    weeks:[
      {'1':idA,'2':idB,'3':idD,'4':idC,'5':idA},
      {'1':idA,'2':idB,'3':idD,'4':idC,'5':idB}
    ]
  };
  const history=[{id:'w1',kind:'workout',payload:{routineId:idA,startedAt:atTime('2026-12-21','12:05'),endedAt:atTime('2026-12-21','13:00'),exercises:[]}}];
  // Missed Tue 22 (B) -> Wed 23 still shows B!
  const group={id:gId,kind:'group',payload:{name:'Nicolas',modality:'Musculação',archived:false,deleted:false,schedule}};
  const active=activeTraining(routines,[group]);
  const rows=timeline(active,history,null,'2026-12-23',atTime('2026-12-23','09:00'));
  assert.equal(rows[0].item.id,idB);
  assert.deepEqual(agendaActions(rows[0],'2026-12-23',null),['view','start','skip','reorder']);

  // Rescheduling a cyclic occurrence via occurrenceSlot / applyScheduleChange works seamlessly
  const ctx={routineId:idB,groupSchedule:schedule,groupRoutines:active,history,today:'2026-12-23'};
  const base=occurrenceSlot(active[1].payload,'2026-12-23',ctx);
  assert.deepEqual(base,{date:'2026-12-23',time:'12:00',cancelled:false});
  const res=applyScheduleChange(active[1].payload,{originalDate:'2026-12-23',base,desired:{date:'2026-12-23',time:'18:30',cancelled:false}},ctx);
  assert.equal(res.status,'changed');
  const movedActive=active.map(r=>r.id===idB?{...r,payload:res.payload}:r);
  assert.equal(projectDay(movedActive,'2026-12-23',{history,today:'2026-12-23'})[0].time,'18:30');
});
