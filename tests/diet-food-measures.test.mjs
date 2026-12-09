import test from 'node:test';
import assert from 'node:assert/strict';
import {foodUnits,portionNutrients} from '../lib/diet-model.mjs';

test('one food can be logged in grams or in label servings without changing macros',()=>{
 const whey={basis_unit:'g',basis_quantity:30,energy_kcal:null,protein_g:25,carbs_g:null,fat_g:null,measures:{serving:30}};
 assert.deepEqual(foodUnits(whey),['g','kg','serving']);
 const dose=portionNutrients(whey,2,'serving');
 assert.deepEqual(dose,portionNutrients(whey,60,'g'));
 assert.equal(dose.protein_g,50);
 assert.equal(dose.energy_kcal,null);
 assert.throws(()=>portionNutrients(whey,2,'unit'));
});
test('a linked legacy food keeps its original base while supporting gram and portion input',()=>{
 const egg={basis_unit:'unit',basis_quantity:1,energy_kcal:73,protein_g:6.1,carbs_g:1.15,fat_g:4.885,measures:{g:0.02,serving:2}};
 assert.deepEqual(portionNutrients(egg,150,'g'),portionNutrients(egg,3,'unit'));
 assert.deepEqual(portionNutrients(egg,300,'g'),portionNutrients(egg,3,'serving'));
});
