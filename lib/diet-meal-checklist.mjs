import { parseDecimal, portionNutrients, totals } from './diet-model.mjs';
import { scaleSnapshot } from './diet-consumption.mjs';

export function buildMealChecklist(meal, customEntry, isCompleted) {
  const planned = meal?.items || [];
  if (customEntry) {
    const used = new Map();
    const rows = (customEntry.items || []).map(item => {
      const k = item.food_id + ':' + item.unit;
      used.set(k, (used.get(k) || 0) + 1);
      return {
        key: 'c:' + item.position,
        foodId: item.food_id,
        foodName: item.food_name,
        unit: item.unit,
        quantity: String(item.quantity),
        checked: true,
        previousPosition: item.position,
        snapshot: item
      };
    });
    for (const p of planned) {
      const k = p.food_id + ':' + p.unit;
      const count = used.get(k) || 0;
      if (count > 0) {
        used.set(k, count - 1);
        continue;
      }
      rows.push({
        key: 'p:' + p.id,
        foodId: p.food_id,
        foodName: p.food_name,
        unit: p.unit,
        quantity: String(p.quantity),
        checked: false,
        snapshotId: p.id,
        snapshot: p
      });
    }
    return rows;
  }

  return planned.map(p => ({
    key: 'p:' + p.id,
    foodId: p.food_id,
    foodName: p.food_name,
    unit: p.unit,
    quantity: String(p.quantity),
    checked: !!isCompleted,
    snapshotId: p.id,
    snapshot: p
  }));
}

export function rowNutrients(row, foods = []) {
  const q = parseDecimal(row?.quantity, { min: 0.001 });
  if (q === null) return null;
  if (row.snapshot) {
    try {
      return scaleSnapshot(row.snapshot, q);
    } catch {
      return null;
    }
  }
  const food = foods.find(f => f.id === row.foodId);
  if (!food) return null;
  try {
    return portionNutrients(food, q, row.unit);
  } catch {
    return null;
  }
}

export function checklistTotals(rows, foods = []) {
  const checkedRows = rows.filter(r => r.checked);
  let invalidCount = 0;
  const items = [];
  for (const row of checkedRows) {
    const q = parseDecimal(row.quantity, { min: 0.001 });
    if (q === null) {
      invalidCount++;
      continue;
    }
    items.push(
      rowNutrients(row, foods) || { energy_kcal: null, protein_g: null, carbs_g: null, fat_g: null }
    );
  }
  return {
    totals: totals(items),
    invalidCount,
    checkedCount: checkedRows.length
  };
}

export function checklistMatchesPlanned(meal, rows) {
  const planned = meal?.items || [];
  const checkedRows = rows.filter(r => r.checked);
  if (checkedRows.length !== planned.length) return false;
  const remaining = checkedRows.map(r => ({
    foodId: r.foodId,
    unit: r.unit,
    quantity: parseDecimal(r.quantity, { min: 0.001 })
  }));
  if (remaining.some(r => r.quantity === null)) return false;

  for (const p of planned) {
    const idx = remaining.findIndex(
      r => r.foodId === p.food_id && r.unit === p.unit && Math.abs(r.quantity - Number(p.quantity)) < 0.0005
    );
    if (idx === -1) return false;
    remaining.splice(idx, 1);
  }
  return true;
}

export function buildConsumeItems(rows) {
  const checkedRows = rows.filter(r => r.checked);
  return checkedRows.map(row => {
    const quantity = parseDecimal(row.quantity, { min: 0.001 });
    if (quantity === null) throw Error('Confira as quantidades.');
    return {
      foodId: row.foodId,
      quantity,
      unit: row.unit,
      ...(row.previousPosition !== undefined
        ? { previousPosition: row.previousPosition }
        : row.snapshotId
          ? { snapshotId: row.snapshotId }
          : {})
    };
  });
}
