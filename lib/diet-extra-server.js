import {normalizeItem,nutrientKeys} from './diet-model.mjs';
export async function extraSnapshot(sql,id,day){
 const [targets,recipes,ingredients,entries,items]=await Promise.all([
 sql`SELECT effective_from::text,energy_kcal,protein_g,carbs_g,fat_g FROM diet_targets WHERE user_id=${id} AND effective_from<=${day}::date ORDER BY effective_from DESC LIMIT 1`,
 sql`SELECT id,name,servings,duration_seconds,instructions FROM diet_recipes WHERE user_id=${id} AND NOT archived ORDER BY name`,
 sql`SELECT recipe_id,food_id,quantity,unit FROM diet_recipe_items WHERE user_id=${id} ORDER BY position`,
 sql`SELECT id,meal_id,name,log_date::text,recipe_info FROM diet_consumption WHERE user_id=${id} AND log_date=${day}::date ORDER BY recorded_at,id`,
 sql`SELECT i.* FROM diet_consumption_items i JOIN diet_consumption c ON c.user_id=i.user_id AND c.id=i.consumption_id WHERE i.user_id=${id} AND c.log_date=${day}::date ORDER BY i.position`]);
 return {target:targets[0]?{effective_from:targets[0].effective_from,...Object.fromEntries(nutrientKeys.map(k=>[k,targets[0][k]==null?null:Number(targets[0][k])]))}:null,recipes:recipes.map(r=>({...r,items:ingredients.filter(i=>i.recipe_id===r.id).map(i=>({food_id:i.food_id,quantity:Number(i.quantity),unit:i.unit}))})),entries:entries.map(e=>({...e,items:items.filter(i=>i.consumption_id===e.id).map(normalizeItem)}))};
}
