import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMealChecklist,
  rowNutrients,
  checklistTotals,
  checklistMatchesPlanned,
  buildConsumeItems
} from '../lib/diet-meal-checklist.mjs';

const meal = {
  id: 'meal-1',
  name: 'Pós-treino',
  items: [
    {
      id: 'item-1',
      food_id: 'food-whey',
      food_name: 'Whey isolado',
      quantity: 30,
      unit: 'g',
      energy_kcal: 120,
      protein_g: 27,
      carbs_g: 1,
      fat_g: 0.5
    },
    {
      id: 'item-2',
      food_id: 'food-banana',
      food_name: 'Banana prata',
      quantity: 100,
      unit: 'g',
      energy_kcal: 98,
      protein_g: 1.3,
      carbs_g: 26,
      fat_g: 0.1
    }
  ]
};

const foods = [
  {
    id: 'food-egg',
    name: 'Ovo cozido',
    basis_quantity: 1,
    basis_unit: 'unit',
    energy_kcal: 70,
    protein_g: 6,
    carbs_g: 0.5,
    fat_g: 5
  }
];

test('buildMealChecklist initializes unlogged, completed, and partial custom entries properly', () => {
  const unlogged = buildMealChecklist(meal, null, false);
  assert.equal(unlogged.length, 2);
  assert.equal(unlogged.every(r => r.checked === false && r.snapshotId), true);

  const completed = buildMealChecklist(meal, null, true);
  assert.equal(completed.every(r => r.checked === true), true);

  const customEntry = {
    id: 'cons-1',
    items: [
      {
        position: 0,
        food_id: 'food-whey',
        food_name: 'Whey isolado',
        quantity: 45,
        unit: 'g',
        energy_kcal: 180,
        protein_g: 40.5,
        carbs_g: 1.5,
        fat_g: 0.75
      },
      {
        position: 1,
        food_id: 'food-egg',
        food_name: 'Ovo cozido',
        quantity: 2,
        unit: 'unit',
        energy_kcal: 140,
        protein_g: 12,
        carbs_g: 1,
        fat_g: 10
      }
    ]
  };

  const merged = buildMealChecklist(meal, customEntry, false);
  assert.equal(merged.length, 3);
  assert.equal(merged[0].checked, true);
  assert.equal(merged[0].previousPosition, 0);
  assert.equal(merged[1].checked, true);
  assert.equal(merged[1].previousPosition, 1);
  assert.equal(merged[2].checked, false);
  assert.equal(merged[2].foodId, 'food-banana');
  assert.equal(merged[2].snapshotId, 'item-2');
});

test('checklistTotals recalculates energy live when editing portion, unchecking, or adding food', () => {
  const rows = buildMealChecklist(meal, null, true);
  const full = checklistTotals(rows, foods);
  assert.equal(full.invalidCount, 0);
  assert.equal(full.checkedCount, 2);
  assert.equal(full.totals.energy_kcal.value, 218);

  rows[0].quantity = '15';
  const wheyRow = rowNutrients(rows[0], foods);
  assert.equal(wheyRow.energy_kcal, 60);

  rows[1].checked = false;
  rows.push({
    key: 'new-1',
    foodId: 'food-egg',
    foodName: 'Ovo cozido',
    unit: 'unit',
    quantity: '2',
    checked: true
  });

  const updated = checklistTotals(rows, foods);
  assert.equal(updated.checkedCount, 2);
  assert.equal(updated.totals.energy_kcal.value, 200);
  assert.equal(updated.totals.protein_g.value, 25.5);

  rows[0].quantity = 'abc';
  const invalid = checklistTotals(rows, foods);
  assert.equal(invalid.invalidCount, 1);
});

test('checklistMatchesPlanned and buildConsumeItems handle planned vs modified checklists', () => {
  const exact = buildMealChecklist(meal, null, true);
  assert.equal(checklistMatchesPlanned(meal, exact), true);

  exact[0].quantity = '35';
  assert.equal(checklistMatchesPlanned(meal, exact), false);

  const unchecked = buildMealChecklist(meal, null, true);
  unchecked[1].checked = false;
  assert.equal(checklistMatchesPlanned(meal, unchecked), false);

  const payload = buildConsumeItems([
    exact[0],
    { key: 'add-1', foodId: 'food-egg', foodName: 'Ovo cozido', unit: 'unit', quantity: '1', checked: true },
    unchecked[1]
  ]);
  assert.deepEqual(payload, [
    { foodId: 'food-whey', quantity: 35, unit: 'g', snapshotId: 'item-1' },
    { foodId: 'food-egg', quantity: 1, unit: 'unit' }
  ]);

  assert.throws(() => buildConsumeItems([{ ...exact[0], quantity: '0' }]), /Confira as quantidades/);
});
