import {portionNutrients,totals,nutrientKeys,toMilli} from './diet-model.mjs';
import {mealNutrients} from './diet-portions.mjs';
export function recipePortion(recipe,servings){
 if(!Number.isInteger(recipe.servings)||recipe.servings<1)throw Error('Porções inválidas');
 const count=toMilli(servings);if(count<=0n)throw Error('Porções inválidas');
 return recipe.items.map(i=>{const q=(toMilli(i.quantity)*count+BigInt(recipe.servings)*500n)/(BigInt(recipe.servings)*1000n);if(q<=0n)throw Error('Porção abaixo da precisão disponível');return {foodId:i.food_id,unit:i.unit,quantity:Number(q)/1000}});
}
export function actualItems(meals,logs,entries,day){
 const todayEntries=entries.filter(e=>e.log_date===day);
 const overridden=new Set(todayEntries.filter(e=>e.meal_id).map(e=>e.meal_id));
 const done=new Set(logs.filter(l=>l.log_date===day&&l.completed).map(l=>l.meal_id));
 return [...meals.filter(m=>done.has(m.id)&&!overridden.has(m.id)).flatMap(mealNutrients),...todayEntries.flatMap(e=>e.items)];
}
export function scaleSnapshot(item,quantity){
 const n=toMilli(quantity),d=toMilli(item.quantity);if(n<=0n||d<=0n)throw Error('Quantidade inválida');
 return Object.fromEntries(nutrientKeys.map(k=>[k,item[k]==null?null:Number((toMilli(item[k])*n+d/2n)/d)/1000]));
}

export function matchRecipePortion(recipes, items) {
 if (items.length < 2 || !items.every(item => item.snapshot)) return null;
 const key = item => item.foodId + ':' + item.unit;
 const quantities = new Map(items.map(item => [key(item), Number(item.quantity)]));
 if (quantities.size !== items.length) return null;

 const matches = [];
 for (const recipe of recipes) {
  if (recipe.items.length !== items.length) continue;
  const first = recipe.items[0];
  const quantity = quantities.get(key({foodId: first.food_id, unit: first.unit}));
  const servings = Math.round(quantity * recipe.servings * 1000 / Number(first.quantity)) / 1000;
  if (!(servings > 0 && servings <= 1000)) continue;
  try {
   const scaled = recipePortion(recipe, servings);
   if (new Set(scaled.map(key)).size === items.length &&
       scaled.every(item => quantities.get(key(item)) === item.quantity)) matches.push({recipe, servings});
  } catch {
   continue;
  }
 }
 return matches.length === 1 ? matches[0] : null;
}
