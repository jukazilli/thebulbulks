import {test} from 'node:test';import assert from 'node:assert/strict';import {activeTraining,visibleGroups,scheduleConflict,groupScheduleConflict,routineDays,routineCards,libraryGroups,inGroup} from '../lib/routine-groups.mjs';
const g=(id,p={})=>({id,kind:'group',payload:{name:id,...p}}),w=(id,groupId,days,time,p={})=>({id,kind:'routine',payload:{groupId,name:id,days,time,modality:'Musculação',...p}});
test('archive and delete group hide schedule without deleting workouts',()=>{const groups=[g('a'),g('b',{archived:true}),g('c',{deleted:true})],items=[w('1','a',[1],'12:00'),w('2','b',[1],'12:00'),w('3','c',[1],'12:00'),w('4','a',[2],'12:00',{archived:true})];assert.deepEqual(activeTraining(items,groups).map(x=>x.id),['1']);assert.deepEqual(visibleGroups(groups).map(x=>x.id),['a']);assert.deepEqual(visibleGroups(groups,true).map(x=>x.id),['b']);assert.equal(items.length,4)});
test('conflicts span groups, ignore self, allow another time or day',()=>{const a=w('a','g1',[1],'12:00'),b=w('b','g2',[1,2],'12:00');assert.equal(scheduleConflict([a],b),'a');assert.equal(scheduleConflict([a],a),null);assert.equal(scheduleConflict([a],w('c','g2',[1],'13:00')),null);assert.equal(scheduleConflict([a],w('c','g2',[2],'12:00')),null)});
test('reagendamento cannot collide with recurring schedule',()=>{const a=w('a','g1',[1],'12:00'),b=w('b','g2',[2],'12:00',{scheduleExceptions:[{originalDate:'2027-01-05',date:'2027-01-04',time:'12:00',cancelled:false}]});assert.equal(scheduleConflict([a],b,'2026-12-07'),'a')});

test('weekly highlights are a Monday-first union, excluding archived workouts and exceptions',()=>{const group=g('a'),items=[w('1','a',[0,1,3],'12:00'),w('2','a',[1,5],'18:00'),w('3','a',[2],'12:00',{archived:true}),w('4','b',[4],'12:00')];assert.deepEqual(routineDays(group,items),[1,3,5,0]);assert.deepEqual(routineDays({...group,payload:{...group.payload,archived:true}},items),[])});
test('archived workouts remain reachable without hiding active siblings',()=>{const groups=[g('a'),g('b',{archived:true}),g('c',{deleted:true})],items=[w('1','a',[1],'12:00'),w('2','a',[2],'12:00',{archived:true}),w('3','b',[3],'12:00'),w('4','c',[4],'12:00')];assert.deepEqual(routineCards(groups,items).map(c=>[c.group.id,c.workouts.map(w=>w.id)]),[['a',['1']]]);assert.deepEqual(routineCards(groups,items,true).map(c=>[c.group.id,c.workouts.map(w=>w.id)]),[['a',['2']],['b',['3']]])});
test('legacy cache creates one read-only fallback per workout, never modality buckets',()=>{const items=[w('1',null,[1],'12:00'),w('2',null,[2],'12:00')],groups=libraryGroups([],items);assert.deepEqual(groups.map(g=>g.id),['legacy:1','legacy:2']);assert.equal(inGroup(items[0],groups[0]),true);assert.equal(inGroup(items[1],groups[0]),false)});

test('Musculação A/B/C share a single card and highlight the combined weekly schedule; HYROX periods remain separate',()=>{const groups=[g('m',{name:'Musculação',modality:'Musculação'}),g('h1',{name:'HYROX manhã',modality:'HYROX'}),g('h2',{name:'HYROX meio-dia',modality:'HYROX'})],items=[w('A','m',[1],'12:00'),w('B','m',[3],'12:00'),w('C','m',[5],'12:00'),w('T','h1',[1,3,5],'07:00'),w('H','h2',[2,4],'12:00')];const cards=routineCards(groups,items);assert.equal(cards.length,3);const m=cards.find(c=>c.group.id==='m');assert.deepEqual(m.days,[1,3,5]);assert.deepEqual(m.workouts.map(x=>x.id),['A','B','C']);assert.deepEqual(cards.find(c=>c.group.id==='h1').days,[1,3,5]);assert.deepEqual(cards.find(c=>c.group.id==='h2').days,[2,4]);assert.equal(activeTraining(items,groups).length,5)});

test('cyclic routine siblings share group slot without conflicting, while distinct groups check time and date overlap',()=>{
 const sched={mode:'cycle',advanceMode:'completion',days:[1,2,3,4,5],time:'12:00',startDate:'2026-12-21',endDate:'2027-06-21',sequence:['A','B','C','D']};
 const cyc=g('cyc',{name:'ABCD',modality:'Musculação',schedule:sched});
 const otherSameWindow=g('other',{name:'Outro',modality:'HYROX',schedule:{mode:'cycle',advanceMode:'calendar',days:[1],time:'12:00',startDate:'2027-01-01',endDate:'2027-02-01',sequence:['X']}});
 const otherAfterWindow=g('later',{name:'Depois',modality:'HYROX',schedule:{mode:'cycle',advanceMode:'calendar',days:[1],time:'12:00',startDate:'2027-07-01',endDate:null,sequence:['Y']}});
 const items=[w('A','cyc',[],'12:00'),w('B','cyc',[],'12:00'),w('X','other',[],'12:00')];
 const activeOnlyCyc=activeTraining([items[0],items[1]],[cyc]);
 assert.equal(scheduleConflict(activeOnlyCyc,activeOnlyCyc[1]),null);
 const activeWithOther=activeTraining(items,[cyc,otherSameWindow]);
 assert.equal(scheduleConflict(activeWithOther,activeWithOther[1]),'X');
 assert.deepEqual(routineDays(cyc,items),[1,2,3,4,5]);
 assert.equal(groupScheduleConflict([cyc,otherSameWindow],items,cyc,'2026-12-15'),'Outro');
 assert.equal(groupScheduleConflict([cyc,otherAfterWindow],items,otherAfterWindow,'2026-12-15'),null);
 assert.equal(groupScheduleConflict([cyc],items,g('new',{name:'Novo',modality:'Cardio',schedule:{...sched,time:'12:00'}}),'2026-12-15'),'ABCD');
});
