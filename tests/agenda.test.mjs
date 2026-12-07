import {test} from 'node:test';import assert from 'node:assert/strict';import {dateKey,dateFromKey,addDays,weekStart,projectDay,timeline,freeState,changeException,occurrenceId,isDateKey,upcomingAgenda,homeAgendaRows,formatDateBR,occurrenceSlot,applyScheduleChange,projectScheduleChanges,canChangeOccurrence,agendaActions,resolveAgendaEntry} from '../lib/agenda.mjs';
const id='22222222-2222-4222-8222-222222222222',day='2026-12-07',routine={id,kind:'routine',payload:{name:'A',modality:'Musculação',days:[1],time:'12:00',exercises:[]}};
test('civil dates and week boundaries',()=>{assert.equal(weekStart('2026-12-13'),day);assert.equal(addDays('2026-12-31',1),'2027-01-01');assert.equal(dateKey(dateFromKey(day)),day);assert.equal(isDateKey('2026-02-30'),false)});
test('exception moves one occurrence, preserving the following week',()=>{const r={...routine,payload:{...routine.payload,scheduleExceptions:changeException(routine.payload,day,'2026-12-08','18:00')}};assert.equal(projectDay([r],day).length,0);assert.equal(projectDay([r],'2026-12-08')[0].key,id+':'+day);assert.equal(projectDay([r],'2026-12-14')[0].time,'12:00')});
test('elapsed time alone never completes training',()=>{const now=+new Date(2026,11,7,13);const rows=timeline([routine],[],null,day,now);assert.equal(rows[0].status,'pending');assert.equal(freeState(rows,now).pending,1);assert.equal(freeState(rows,now).current,null)});
test('explicit occurrence completion and legacy history matching',()=>{const now=+new Date(2026,11,7,13),w={id:'w',payload:{routineId:id,occurrenceKey:id+':'+day,startedAt:now,endedAt:now,exercises:[]}};assert.equal(timeline([routine],[w],null,day,now)[0].status,'completed');delete w.payload.occurrenceKey;assert.equal(timeline([routine],[w],null,day,now)[0].status,'completed')});
test('cancelled occurrence and stable UUID',async()=>{const r={...routine,payload:{...routine.payload,scheduleExceptions:changeException(routine.payload,day,day,'12:00',true)}};assert.equal(timeline([r],[],null,day,+dateFromKey(day))[0].status,'cancelled');const a=await occurrenceId(id+':'+day);assert.match(a,/^[0-9a-f-]{36}$/);assert.equal(a,await occurrenceId(id+':'+day));assert.notEqual(a,await occurrenceId(id+':2026-12-14'))});

const second={...routine,id:'33333333-3333-4333-8333-333333333333',payload:{...routine.payload,name:'B',time:'19:00'}};
const nextDay={...routine,id:'44444444-4444-4444-8444-444444444444',payload:{...routine.payload,name:'C',days:[2],time:'07:00'}};
test('compact and medium show exactly the next one or two, never an elapsed backlog',()=>{const now=+new Date(2026,11,7,13),rs=[routine,second,nextDay];assert.deepEqual(homeAgendaRows(rs,[],null,null,now,0).map(o=>o.item.payload.name),['B']);assert.deepEqual(homeAgendaRows(rs,[],null,null,now,1).map(o=>o.item.payload.name),['B','C']);assert.equal(homeAgendaRows(rs,[],null,day,now,2).length,2)});
test('upcoming crosses midnight and skips completed or cancelled occurrences',()=>{const now=+new Date(2026,11,7,20),r={...nextDay,payload:{...nextDay.payload,scheduleExceptions:changeException(nextDay.payload,'2026-12-08','2026-12-08','07:00',true)}};const rows=upcomingAgenda([routine,r],[],null,now,1);assert.equal(rows[0].date,'2026-12-14');const w={id:'w',payload:{routineId:routine.id,occurrenceKey:routine.id+':'+day,startedAt:now,endedAt:now,exercises:[]}};assert.equal(upcomingAgenda([routine,second],[w],null,+new Date(2026,11,7,10),1)[0].item.id,second.id)});
test('known duration keeps a current slot; unknown duration is not fabricated',()=>{const now=+new Date(2026,11,7,12,20);assert.equal(upcomingAgenda([routine,second],[],null,now,1)[0].item.id,second.id);const withDuration={...routine,payload:{...routine.payload,plannedMinutes:60}};assert.equal(upcomingAgenda([withDuration,second],[],null,now,1)[0].item.id,routine.id)});
test('active session reserves one visible slot and remains separate',()=>{const now=+new Date(2026,11,7,10),draft={payload:{occurrenceKey:routine.id+':'+day,routineId:routine.id,startedAt:now}};assert.equal(homeAgendaRows([routine,second],[],draft,null,now,0).length,0);assert.equal(homeAgendaRows([routine,second],[],draft,null,now,1)[0].item.id,second.id);assert.equal(homeAgendaRows([routine,second],[],draft,day,now,2).some(o=>o.status==='active'),false)});

test('Brazilian date display is numeric and independent of browser locale',()=>{assert.equal(formatDateBR('2026-12-07'),'07/12/2026');assert.equal(formatDateBR('2028-02-29'),'29/02/2028');assert.equal(formatDateBR('2026-02-29'),'');assert.equal(formatDateBR(''),'');assert.equal(formatDateBR('2026-01-02'),'02/01/2026')});

test('autosave patch preserves unrelated fields and is idempotent',()=>{const p={...routine.payload,name:'Updated elsewhere'},base=occurrenceSlot(p,day),op={originalDate:day,base,desired:{...base,time:'18:00'}};const a=applyScheduleChange(p,op);assert.equal(a.status,'changed');assert.equal(a.payload.name,'Updated elsewhere');assert.equal(applyScheduleChange(a.payload,op).status,'unchanged');assert.equal(applyScheduleChange(a.payload,{...op,desired:{...base,time:'19:00'}}).status,'conflict');assert.equal(projectDay([{...routine,payload:a.payload}],'2026-12-14')[0].time,'12:00')});
test('queued changes compose without changing confirmed revision',()=>{const base=occurrenceSlot(routine.payload,day),desired={...base,date:'2026-12-08'},a={routineId:id,originalDate:day,base,desired},b={...a,base:desired,desired:{...desired,time:'19:00'}};const [r]=projectScheduleChanges([{...routine,revision:4}],[a,b]);assert.equal(r.revision,4);assert.equal(projectDay([r],'2026-12-08')[0].time,'19:00');assert.equal(projectDay([r],day).length,0);assert.equal(projectScheduleChanges([routine],[{...a,state:'blocked'}])[0],routine)});
test('unperformed workouts remain available today but expire after the civil day',()=>{const todayRows=timeline([routine],[],null,day,+new Date(2026,11,7,23,59)),past=timeline([routine],[],null,day,+new Date(2026,11,8,0,0));assert.equal(canChangeOccurrence(todayRows[0],day),true);assert.equal(past[0].status,'unrecorded');assert.equal(canChangeOccurrence(past[0],'2026-12-08'),false)});

test('agenda actions allow viewing without starting and respect occurrence status',()=>{
 const now=+new Date(2026,11,7,10),o=timeline([routine],[],null,day,now)[0];
 assert.deepEqual(agendaActions(o,day,null),['view','start']);
 assert.deepEqual(agendaActions(o,day,{id:'active'}),['view']);
 assert.deepEqual(agendaActions({...o,status:'completed'},day,null),['view']);
 assert.deepEqual(agendaActions({...o,status:'unrecorded'},'2026-12-08',null),['view']);
 assert.deepEqual(agendaActions({...o,status:'cancelled'},day,null),['view']);
 const boxer={...o,item:{...routine,payload:{...routine.payload,modality:'Boxer'}}};
 assert.deepEqual(agendaActions(boxer,day,null),['view','complete']);
 assert.deepEqual(agendaActions({...boxer,date:'2026-12-08'},day,null),['view']);
});
test('open sheet resolves latest occurrence after move or completion',()=>{
 const now=+new Date(2026,11,7,10),o=timeline([routine],[],null,day,now)[0];
 const moved={...routine,payload:{...routine.payload,scheduleExceptions:changeException(routine.payload,day,'2026-12-08','19:00')}};
 assert.equal(resolveAgendaEntry([moved],[],null,o,now).time,'19:00');
 const w={id:'w',kind:'workout',payload:{routineId:id,occurrenceKey:o.key,startedAt:now,endedAt:now,exercises:[]}};
 assert.deepEqual(agendaActions(resolveAgendaEntry([routine],[w],null,o,now),day,null),['view']);
 assert.equal(resolveAgendaEntry([],[],null,o,now),null);
});
