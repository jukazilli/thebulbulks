import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogFood,foodCatalog,searchFoodCatalog} from '../lib/diet-food-catalog.mjs';
import {portionNutrients} from '../lib/diet-model.mjs';

test('catalog contains 200 distinct foods with four finite nutrients',()=>{
 assert.equal(foodCatalog.length,200);
 assert.equal(new Set(foodCatalog.map(food=>food.id)).size,200);
 assert.ok(foodCatalog.every(food=>['energy_kcal','protein_g','carbs_g','fat_g'].every(key=>Number.isFinite(food[key])&&food[key]>=0)));
 assert.equal(searchFoodCatalog('grao bico','Leguminosas')[0].id,575);
});
test('100 g and one 100 g serving use the same nutrition, including when scaled to three servings',()=>{
 const grams=catalogFood(601,'g'),serving=catalogFood(601,'serving');
 assert.notEqual(grams.id,serving.id);
 assert.deepEqual(portionNutrients(grams,100,'g'),portionNutrients(serving,1,'serving'));
 assert.deepEqual(portionNutrients(grams,300,'g'),portionNutrients(serving,3,'serving'));
 assert.equal(portionNutrients(serving,3,'serving').energy_kcal,438);
});
test('a defined 50 g egg unit scales to 150 g for three and measures are not guessed',()=>{
 const egg=catalogFood(488,'unit'),grams=catalogFood(488,'g');
 assert.ok(Math.abs(portionNutrients(egg,3,'unit').energy_kcal-portionNutrients(grams,150,'g').energy_kcal)<=0.002);
 assert.equal(catalogFood(601,'unit'),null);
 assert.equal(catalogFood(999,'g'),null);
});
