import test from 'node:test';import assert from 'node:assert/strict';import {recipePortion,actualItems,scaleSnapshot,matchRecipePortion} from '../lib/diet-consumption.mjs';import {extraMutation} from '../lib/diet-extra-contracts.mjs';import {totals} from '../lib/diet-model.mjs';
const id='00000000-0000-4000-8000-000000000001',mealId='00000000-0000-4000-8000-000000000002',date='2026-12-08';
test('recipe portions scale precisely with rounding and reject invalid portion counts',()=>{const r={servings:4,items:[{food_id:id,quantity:250.125,unit:'g'}]};assert.deepEqual(recipePortion(r,2),[{foodId:id,quantity:125.063,unit:'g'}]);assert.equal(recipePortion(r,0.5)[0].quantity,31.266);assert.throws(()=>recipePortion(r,0));assert.throws(()=>recipePortion({...r,servings:0},1))});
test('personalized consumption overrides a confirmed meal exactly once and includes extras only on selected date',()=>{const meals=[{id:mealId,items:[{energy_kcal:400}]}],logs=[{meal_id:mealId,log_date:date,completed:true}],entries=[{meal_id:mealId,log_date:date,items:[{energy_kcal:200}]},{meal_id:null,log_date:date,items:[{energy_kcal:100}]},{meal_id:null,log_date:'2026-12-07',items:[{energy_kcal:900}]}];assert.equal(totals(actualItems(meals,logs,entries,date)).energy_kcal.value,300);assert.equal(totals(actualItems(meals,logs,[],date)).energy_kcal.value,400);assert.equal(actualItems(meals,[],[],date).length,0)});
test('editing a saved snapshot rescales original nutrition without replacing unknowns',()=>{assert.deepEqual(scaleSnapshot({quantity:250,energy_kcal:412.5,protein_g:77.5,carbs_g:null,fat_g:9},125),{energy_kcal:206.25,protein_g:38.75,carbs_g:null,fat_g:4.5});assert.throws(()=>scaleSnapshot({quantity:100},0))});
test('target contract rejects invalid dates, strings and zero goals but accepts absent macros',()=>{const v={action:'target',effective_from:date,energy_kcal:1908,protein_g:174,carbs_g:null,fat_g:null};assert.equal(extraMutation.safeParse(v).success,true);for(const p of [{energy_kcal:'1908'},{protein_g:0},{effective_from:'2026-02-30'}])assert.equal(extraMutation.safeParse({...v,...p}).success,false)});
test('recipe accepts integer servings and duration and numeric ingredients only',()=>{const v={action:'recipe',id,name:'Receita',servings:4,duration_seconds:900,instructions:'',items:[{foodId:id,quantity:40.25,unit:'g'}]};assert.equal(extraMutation.safeParse(v).success,true);for(const p of [{servings:1.5},{duration_seconds:'00:15:00'},{items:[{foodId:id,quantity:'40 g',unit:'g'}]}])assert.equal(extraMutation.safeParse({...v,...p}).success,false)});
test('consumption permits extras and planned edits but rejects ambiguous snapshots',()=>{const v={action:'consume',id,mealId:null,date,name:'Lanche',items:[{foodId:id,quantity:50,unit:'g'}]};assert.equal(extraMutation.safeParse(v).success,true);assert.equal(extraMutation.safeParse({...v,mealId,items:[{...v.items[0],snapshotId:id}]}).success,true);assert.equal(extraMutation.safeParse({...v,items:[{...v.items[0],previousPosition:0,snapshotId:id}]}).success,false)});

test('recognizes a complete recipe at a fractional portion and leaves altered or ambiguous meals ungrouped', () => {
 const recipe = {servings: 1, items: [
  {food_id: id, unit: 'g', quantity: 100},
  {food_id: mealId, unit: 'unit', quantity: 2}
 ]};
 const items = [
  {foodId: mealId, unit: 'unit', quantity: '1', snapshot: {}},
  {foodId: id, unit: 'g', quantity: '50', snapshot: {}}
 ];
 assert.deepEqual(matchRecipePortion([recipe], items), {recipe, servings: 0.5});
 assert.equal(matchRecipePortion([recipe, {...recipe}], items), null);
 assert.equal(matchRecipePortion([recipe], [{...items[0], quantity: '2'}, items[1]]), null);
});
