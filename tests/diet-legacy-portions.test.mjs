import test from 'node:test';import assert from 'node:assert/strict';
import {plans,foods,legacyGroceries,legacyTasks,FIRST,V2,V2_WEEK} from '../lib/diet-legacy.mjs';
import {groupPortions,mealNutrients} from '../lib/diet-portions.mjs';
import {actualItems} from '../lib/diet-consumption.mjs';
import {totals} from '../lib/diet-model.mjs';
test('source dates and estimated daily totals are preserved without assigning ingredient nutrients',()=>{assert.equal(FIRST,'2026-11-30');assert.equal(V2,'2026-12-06');assert.equal(V2_WEEK,'2026-12-07');assert.deepEqual(plans.map(p=>[p.meals.reduce((s,m)=>s+m.energy,0),p.meals.reduce((s,m)=>s+m.protein,0)]),[[2083,169],[1908,174]]);assert.equal(plans[1].meals[2].time,null);assert.equal(plans[1].meals[2].note,'Após o treino');assert.equal(foods.some(f=>f.energy_kcal!=null),false)});
test('legacy groceries preserve stable original indexes and quantities',()=>{const a=legacyGroceries('2026-11-30'),b=legacyGroceries('2026-12-07');assert.equal(a.length,9);assert.deepEqual(b.map(r=>r.index),[0,1,2,3,4,6,7]);assert.equal(b.find(r=>r.index===1).quantity,49);assert.equal(a.find(r=>r.index===8).quantity,null);assert.equal(a.find(r=>r.index===8).quantity_note,'Consumo semanal');assert.equal(b.reduce((s,r)=>s+r.estimated_cents,0),12765)});
test('source batch tasks preserve 3 and 4 day quantities',()=>{assert.equal(legacyTasks('2026-12-07',0)[0].quantity,21);assert.equal(legacyTasks('2026-12-07',1)[1].quantity,1400);assert.equal(legacyTasks('2026-11-30',0)[0].quantity,15)});
test('assembly groups repeated occurrences and keeps different meal versions separate',()=>{const item={meal_id:'v1-lunch',meal_name:'Almoço',item_id:'chicken',food_id:'chicken',food_name:'Frango',quantity:'250.125',unit:'g'};const rows=[{...item,day:'2026-12-01'},{...item,day:'2026-12-02'},{...item,day:'2026-12-02',item_id:'potato',food_id:'potato',food_name:'Batata',quantity:300},{...item,day:'2026-12-06',meal_id:'v2-lunch'}];const result=groupPortions(rows);assert.equal(result.length,2);assert.equal(result[0].portions,2);assert.equal(result[0].ingredients.length,2);assert.equal(result[0].ingredients[0].quantity,250.125);assert.equal(result[1].portions,1)});
test('legacy meal totals count only full confirmations; personalized intake remains unknown where source is unknown',()=>{const m={id:'meal',legacy_energy_kcal:659,legacy_protein_g:84,items:[{energy_kcal:null,protein_g:null,carbs_g:null,fat_g:null}]};const logs=[{meal_id:'meal',log_date:'2026-12-08',completed:true}];assert.equal(totals(mealNutrients(m)).energy_kcal.value,659);assert.equal(totals(actualItems([m],logs,[],'2026-12-08')).protein_g.value,84);const t=totals(actualItems([m],logs,[{meal_id:'meal',log_date:'2026-12-08',items:m.items}],'2026-12-08'));assert.equal(t.energy_kcal.complete,false)});

test('an enriched imported meal uses ingredient nutrients for full and adjusted intake', () => {
 const item = {energy_kcal: 219, protein_g: 18.3, carbs_g: 3.45, fat_g: 14.655};
 const meal = {id: 'meal', legacy_energy_kcal: 216, legacy_protein_g: 19, items: [item]};
 assert.deepEqual(mealNutrients(meal), [item]);
 const day = '2026-12-09';
 const logs = [{meal_id: 'meal', log_date: day, completed: true}];
 assert.equal(totals(actualItems([meal], logs, [], day)).carbs_g.value, 3.45);
 const adjusted = {meal_id: 'meal', log_date: day, items: [{...item, energy_kcal: 438}]};
 assert.equal(totals(actualItems([meal], logs, [adjusted], day)).energy_kcal.value, 438);
});
