import {auth} from '../../../../lib/auth';
import {neon} from '@neondatabase/serverless';
import {dayQuery} from '../../../../lib/diet-contracts.mjs';
import {extraMutation} from '../../../../lib/diet-extra-contracts.mjs';
import {civilDate,weekday,normalizeFood,normalizeItem,portionNutrients,nutrientKeys} from '../../../../lib/diet-model.mjs';
import {extraSnapshot as snapshot} from '../../../../lib/diet-extra-server';
import {scaleSnapshot,recipePortion} from '../../../../lib/diet-consumption.mjs';
export const dynamic='force-dynamic';
const reply=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'private, no-store'}});
async function account(req){const {data}=await auth.getSession();const id=data?.user?.id;return id&&id===req.headers.get('x-bulbulks-account')?id:null}
const query=req=>{const p=new URL(req.url).searchParams;return dayQuery.safeParse({day:p.get('day'),zone:p.get('zone')})};
export async function GET(req){try{const id=await account(req),q=query(req);if(!id)return reply({error:'Entre novamente.'},401);if(!q.success)return reply({error:'Data inválida.'},400);return reply(await snapshot(neon(process.env.DATABASE_URL),id,q.data.day))}catch(e){console.error('diet extra GET',e.code||e.name);return reply({error:'Não foi possível carregar o diário.'},503)}}
export async function POST(req){try{
 const origin=req.headers.get('origin');if(origin&&origin!==new URL(req.url).origin)return reply({error:'Origem inválida.'},403);
 const id=await account(req),q=query(req);if(!id)return reply({error:'Entre novamente.'},401);if(!q.success)return reply({error:'Data inválida.'},400);
 const raw=await req.text();if(raw.length>50000)return reply({error:'Dados muito grandes.'},413);let p;try{p=extraMutation.safeParse(JSON.parse(raw))}catch{return reply({error:'Dados inválidos.'},400)}if(!p.success)return reply({error:'Confira os campos.'},400);
 const v=p.data,sql=neon(process.env.DATABASE_URL),today=civilDate(new Date(),q.data.zone);
 const lock=sql`SELECT pg_advisory_xact_lock(hashtextextended(${id},81008))`;
 if(v.action==='target'){
  if(v.effective_from<today)return reply({error:'A meta não pode começar no passado.'},400);
  await sql`INSERT INTO diet_targets(user_id,effective_from,energy_kcal,protein_g,carbs_g,fat_g) VALUES(${id},${v.effective_from}::date,${v.energy_kcal},${v.protein_g},${v.carbs_g},${v.fat_g}) ON CONFLICT(user_id,effective_from) DO UPDATE SET energy_kcal=EXCLUDED.energy_kcal,protein_g=EXCLUDED.protein_g,carbs_g=EXCLUDED.carbs_g,fat_g=EXCLUDED.fat_g`;
 }
 if(v.action==='archiveRecipe')await sql`UPDATE diet_recipes SET archived=true WHERE user_id=${id} AND id=${v.id}::uuid`;
 if(v.action==='recipe'||v.action==='consume'){
  const foods=new Map((await sql`SELECT * FROM diet_foods WHERE user_id=${id} AND NOT archived`).map(f=>[f.id,normalizeFood(f)]));
  let planned=new Map(),previous=new Map();
  if(v.action==='consume'){const rows=await sql`SELECT i.* FROM diet_consumption_items i JOIN diet_consumption c ON c.user_id=i.user_id AND c.id=i.consumption_id WHERE i.user_id=${id} AND c.id=${v.id}::uuid AND c.log_date=${v.date}::date AND c.meal_id IS NOT DISTINCT FROM ${v.mealId}::uuid`;previous=new Map(rows.map(i=>[i.position,normalizeItem(i)]))}
  if(v.action==='consume'&&v.mealId){const rows=await sql`SELECT i.* FROM diet_meal_items i WHERE i.user_id=${id} AND i.meal_id=${v.mealId}::uuid`;planned=new Map(rows.map(i=>[i.id,normalizeItem(i)]))}
  const items=[];
  for(const [position,i] of v.items.entries()){
   const old=i.previousPosition!==undefined?previous.get(i.previousPosition):i.snapshotId?planned.get(i.snapshotId):null,f=foods.get(i.foodId);
   if((i.snapshotId||i.previousPosition!==undefined)&&(!old||old.food_id!==i.foodId||old.unit!==i.unit))return reply({error:'Ingrediente planejado inválido.'},400);
   if(!old&&!f)return reply({error:'Alimento indisponível.'},400);
   let n;try{n=old?scaleSnapshot(old,i.quantity):portionNutrients(f,i.quantity,i.unit)}catch{return reply({error:'Confira as quantidades e unidades.'},400)}
   if(Object.values(n).some(x=>x!==null&&x>999999999))return reply({error:'Quantidade nutricional fora do limite.'},400);
   items.push({position,food_id:i.foodId,food_name:old?.food_name||f.name,quantity:i.quantity,unit:i.unit,...n})
  }
  if(v.action==='recipe')await sql.transaction([lock,
   sql`INSERT INTO diet_recipes(user_id,id,name,servings,duration_seconds,instructions) VALUES(${id},${v.id}::uuid,${v.name},${v.servings},${v.duration_seconds},${v.instructions}) ON CONFLICT(user_id,id) DO UPDATE SET name=EXCLUDED.name,servings=EXCLUDED.servings,duration_seconds=EXCLUDED.duration_seconds,instructions=EXCLUDED.instructions,archived=false`,
   sql`DELETE FROM diet_recipe_items WHERE user_id=${id} AND recipe_id=${v.id}::uuid`,
   sql`INSERT INTO diet_recipe_items(user_id,recipe_id,position,food_id,quantity,unit) SELECT ${id},${v.id}::uuid,x.position,x.food_id,x.quantity,x.unit FROM jsonb_to_recordset(${JSON.stringify(items)}::jsonb) AS x(position int,food_id uuid,quantity numeric,unit text)`]);
  else{
   if(v.date>today||v.date!==q.data.day)return reply({error:'Selecione uma data válida de consumo.'},400);
   let recipeInfo=null;
   if(v.recipe){
    const [saved]=await sql`SELECT recipe_info FROM diet_consumption WHERE user_id=${id} AND id=${v.id}::uuid AND log_date=${v.date}::date`;
    const prior=saved?.recipe_info;
    if(prior?.id===v.recipe.id&&v.items.every(item=>item.previousPosition!==undefined)){
     const factor=v.recipe.servings/prior.servings;
     if(v.items.length!==previous.size||v.items.some(item=>Math.abs(item.quantity-previous.get(item.previousPosition).quantity*factor)>0.001))return reply({error:'Confira as porções da receita.'},400);
     recipeInfo={...prior,servings:v.recipe.servings};
    }else{
     const [recipe]=await sql`SELECT id,name,servings FROM diet_recipes WHERE user_id=${id} AND id=${v.recipe.id}::uuid AND NOT archived`;
     if(!recipe)return reply({error:'Receita indisponível.'},400);
     recipe.items=await sql`SELECT food_id,quantity,unit FROM diet_recipe_items WHERE user_id=${id} AND recipe_id=${recipe.id}::uuid ORDER BY position`;
     let expected;
     try{expected=recipePortion({...recipe,items:recipe.items.map(item=>({...item,quantity:Number(item.quantity)}))},v.recipe.servings)}catch{return reply({error:'Confira as porções da receita.'},400)}
     if(expected.length!==v.items.length||expected.some((item,index)=>item.foodId!==v.items[index].foodId||item.unit!==v.items[index].unit||item.quantity!==v.items[index].quantity))return reply({error:'A receita mudou. Selecione-a novamente.'},409);
     recipeInfo={id:recipe.id,name:recipe.name,servings:v.recipe.servings};
    }
   }
   // A single statement gates all writes on membership of the scheduled meal and immutable entry identity.
   const [,rows]=await sql.transaction([lock,sql`WITH eligible AS (SELECT 1 WHERE ${v.mealId}::uuid IS NULL OR EXISTS(SELECT 1 FROM diet_meals WHERE user_id=${id} AND id=${v.mealId}::uuid AND version_id=(SELECT version_id FROM diet_schedule WHERE user_id=${id} AND weekday=${weekday(v.date)} AND effective_from<=${v.date}::date ORDER BY effective_from DESC LIMIT 1))),
    saved AS (INSERT INTO diet_consumption(user_id,id,meal_id,log_date,name,recipe_info) SELECT ${id},${v.id}::uuid,${v.mealId}::uuid,${v.date}::date,${v.name},${recipeInfo?JSON.stringify(recipeInfo):null}::jsonb FROM eligible WHERE true ON CONFLICT(user_id,id) DO UPDATE SET name=EXCLUDED.name,recipe_info=EXCLUDED.recipe_info,recorded_at=now() WHERE diet_consumption.log_date=EXCLUDED.log_date AND diet_consumption.meal_id IS NOT DISTINCT FROM EXCLUDED.meal_id RETURNING id),
    removed AS (DELETE FROM diet_consumption_items WHERE user_id=${id} AND consumption_id IN (SELECT id FROM saved) AND position NOT IN (SELECT x.position FROM jsonb_to_recordset(${JSON.stringify(items)}::jsonb) AS x(position int))),
    written AS (INSERT INTO diet_consumption_items(user_id,consumption_id,position,food_id,food_name,quantity,unit,energy_kcal,protein_g,carbs_g,fat_g) SELECT ${id},s.id,x.position,x.food_id,x.food_name,x.quantity,x.unit,x.energy_kcal,x.protein_g,x.carbs_g,x.fat_g FROM saved s CROSS JOIN jsonb_to_recordset(${JSON.stringify(items)}::jsonb) AS x(position int,food_id uuid,food_name text,quantity numeric,unit text,energy_kcal numeric,protein_g numeric,carbs_g numeric,fat_g numeric) WHERE true ON CONFLICT(user_id,consumption_id,position) DO UPDATE SET food_id=EXCLUDED.food_id,food_name=EXCLUDED.food_name,quantity=EXCLUDED.quantity,unit=EXCLUDED.unit,energy_kcal=EXCLUDED.energy_kcal,protein_g=EXCLUDED.protein_g,carbs_g=EXCLUDED.carbs_g,fat_g=EXCLUDED.fat_g RETURNING consumption_id)
    SELECT id FROM saved`]);if(!rows.length)return reply({error:'Refeição ou registro indisponível.'},409)
  }
 }
 if(v.action==='removeConsumption'){if(v.date>today||v.date!==q.data.day)return reply({error:'Data inválida.'},400);await sql.transaction([lock,sql`WITH removed AS (DELETE FROM diet_consumption WHERE user_id=${id} AND id=${v.id}::uuid AND log_date=${v.date}::date RETURNING meal_id,log_date) UPDATE diet_logs l SET completed=false,recorded_at=now(),sync_revision=gen_random_uuid() FROM removed r WHERE l.user_id=${id} AND l.meal_id=r.meal_id AND l.log_date=r.log_date`])}
 return reply(await snapshot(sql,id,q.data.day));
 }catch(e){if(e.code==='23505')return reply({error:'Já existe um registro para esta refeição. Atualize a tela.'},409);console.error('diet extra POST',e.code||e.name);return reply({error:'Não foi possível salvar o diário.'},503)}}
