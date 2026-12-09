import {nutrientKeys} from './diet-model.mjs';
export function mealNutrients(meal){
 const items = meal.items ?? [];
 if (items.length && items.every(item => nutrientKeys.every(key => item[key] != null))) return items;
 if(meal.legacy_energy_kcal!=null||meal.legacy_protein_g!=null)return [{energy_kcal:meal.legacy_energy_kcal??null,protein_g:meal.legacy_protein_g??null,carbs_g:null,fat_g:null}];
 return meal.items;
}
export function groupPortions(rows){
 const meals=new Map();
 for(const r of rows){
  let m=meals.get(r.meal_id);if(!m){m={meal_id:r.meal_id,name:r.meal_name,days:new Set(),ingredients:new Map()};meals.set(r.meal_id,m)}
  m.days.add(r.day);if(!m.ingredients.has(r.item_id))m.ingredients.set(r.item_id,{food_id:r.food_id,name:r.food_name,quantity:Number(r.quantity),unit:r.unit});
 }
 return [...meals.values()].map(m=>({meal_id:m.meal_id,name:m.name,portions:m.days.size,ingredients:[...m.ingredients.values()]}));
}
