import {auth} from '../../../lib/auth';
import {neon} from '@neondatabase/serverless';
import {extraSnapshot} from '../../../lib/diet-extra-server';
import {dayQuery,mutationSchema} from '../../../lib/diet-contracts.mjs';
import {civilDate,weekday,monday,addDays,normalizeFood,normalizeItem,portionNutrients} from '../../../lib/diet-model.mjs';
export const dynamic='force-dynamic';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
async function account(req){const {data}=await auth.getSession();const id=data?.user?.id;if(!id)return {error:reply({error:'Entre novamente.'},401)};if(req.headers.get('x-bulbulks-account')!==id)return {error:reply({error:'Conta diferente. Entre novamente.'},403)};return {id}}
const query=req=>{const u=new URL(req.url);return dayQuery.safeParse({day:u.searchParams.get('day'),zone:u.searchParams.get('zone'),version:u.searchParams.get('version')||undefined})};
async function versionDetails(sql,id,version){
 if(!version)return null;
 const [head,meals,items,days]=await Promise.all([
 sql`SELECT id,plan_id,name,effective_from::text FROM diet_plan_versions WHERE user_id=${id} AND id=${version}::uuid`,
 sql`SELECT id,name,position,schedule_type,meal_time::text,training_id,routine_group_id,offset_seconds,schedule_note,legacy_energy_kcal,legacy_protein_g FROM diet_meals WHERE user_id=${id} AND version_id=${version}::uuid ORDER BY position`,
 sql`SELECT i.id,i.meal_id,i.food_id,i.quantity,i.unit,i.food_name,i.preparation,i.energy_kcal,i.protein_g,i.carbs_g,i.fat_g FROM diet_meal_items i JOIN diet_meals m ON m.user_id=i.user_id AND m.id=i.meal_id WHERE i.user_id=${id} AND m.version_id=${version}::uuid ORDER BY i.position`,
 sql`SELECT weekday FROM diet_schedule WHERE user_id=${id} AND version_id=${version}::uuid ORDER BY weekday`]);
 if(!head.length)return null;
 return {...head[0],weekdays:days.map(r=>r.weekday),meals:meals.map(m=>({...m,legacy_energy_kcal:m.legacy_energy_kcal==null?null:Number(m.legacy_energy_kcal),legacy_protein_g:m.legacy_protein_g==null?null:Number(m.legacy_protein_g),items:items.filter(i=>i.meal_id===m.id).map(normalizeItem)}))};
}
async function snapshot(sql,id,q){
 const week=monday(q.day);
 const [foods,plans,scheduled,logs,catalog]=await Promise.all([
 sql`SELECT id,name,preparation,basis_unit,basis_quantity,energy_kcal,protein_g,carbs_g,fat_g,source,archived,catalog_key,category,measures FROM diet_foods WHERE user_id=${id} ORDER BY archived,name`,
 sql`SELECT DISTINCT ON (plan_id) id,plan_id,name,effective_from::text FROM diet_plan_versions WHERE user_id=${id} ORDER BY plan_id,effective_from DESC`,
 sql`SELECT version_id FROM diet_schedule WHERE user_id=${id} AND weekday=${weekday(q.day)} AND effective_from<=${q.day}::date ORDER BY effective_from DESC LIMIT 1`,
 sql`SELECT meal_id,log_date::text,completed,sync_revision FROM diet_logs WHERE user_id=${id} AND log_date BETWEEN ${week}::date AND ${addDays(week,6)}::date`,
 sql`SELECT id,name,preparation,basis_unit,basis_quantity,energy_kcal,protein_g,carbs_g,fat_g,source,catalog_key,category,measures FROM diet_foods WHERE user_id='diet-catalog' AND NOT archived ORDER BY name`]);
 const current=await versionDetails(sql,id,scheduled[0]?.version_id);
 const editing=q.version?await versionDetails(sql,id,q.version):null;
 const weights=await sql`SELECT weight_grams,measured_at FROM weight_entries WHERE user_id=${id} AND measured_at < (${addDays(q.day,1)}::date::timestamp AT TIME ZONE ${q.zone}) ORDER BY measured_at DESC,id DESC LIMIT 1`;
 return {day:q.day,week,foods:foods.map(normalizeFood),catalog:catalog.map(normalizeFood),plans,current,editing,logs,weight:weights[0]?{grams:Number(weights[0].weight_grams),date:civilDate(new Date(weights[0].measured_at),q.zone)}:null,...await extraSnapshot(sql,id,q.day)};
}
export async function GET(req){try{const a=await account(req);if(a.error)return a.error;const q=query(req);if(!q.success)return reply({error:'Data ou fuso inválido.'},400);return reply(await snapshot(neon(process.env.DATABASE_URL),a.id,q.data))}catch(e){console.error('diet GET',e.code||e.name);return reply({error:'Não foi possível carregar a dieta.'},503)}}
export async function POST(req){try{
 const origin=req.headers.get('origin');if(origin&&origin!==new URL(req.url).origin)return reply({error:'Origem inválida.'},403);
 const a=await account(req);if(a.error)return a.error;const id=a.id,q=query(req);if(!q.success)return reply({error:'Data ou fuso inválido.'},400);
 const raw=await req.text();if(raw.length>150000)return reply({error:'Plano muito grande.'},413);
 let parsed;try{parsed=mutationSchema.safeParse(JSON.parse(raw))}catch{return reply({error:'Dados inválidos.'},400)}
 if(!parsed.success)return reply({error:'Confira os campos informados.'},400);
 const v=parsed.data,sql=neon(process.env.DATABASE_URL),today=civilDate(new Date(),q.data.zone);
 let selectedFoodId=null;
 if(v.action==='food'){
  const f=v.food;
  const duplicate=await sql`SELECT id FROM diet_foods WHERE user_id=${id} AND NOT archived AND id<>${f.id}::uuid AND translate(lower(btrim(name)), 'áàãâäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc')=translate(lower(btrim(${f.name})), 'áàãâäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc') AND preparation=${f.preparation}`;
  if(duplicate.length)return reply({error:'Este alimento já está cadastrado. Selecione o existente ou informe a marca.'},409);
  await sql`INSERT INTO diet_foods(user_id,id,name,preparation,basis_unit,basis_quantity,energy_kcal,protein_g,carbs_g,fat_g,source,measures)
  VALUES(${id},${f.id}::uuid,${f.name},${f.preparation},${f.basis_unit},${f.basis_quantity},${f.energy_kcal},${f.protein_g},${f.carbs_g},${f.fat_g},${f.source},${JSON.stringify(f.measures??{})}::jsonb)
  ON CONFLICT(user_id,id) DO UPDATE SET name=EXCLUDED.name,preparation=EXCLUDED.preparation,basis_unit=EXCLUDED.basis_unit,basis_quantity=EXCLUDED.basis_quantity,energy_kcal=EXCLUDED.energy_kcal,protein_g=EXCLUDED.protein_g,carbs_g=EXCLUDED.carbs_g,fat_g=EXCLUDED.fat_g,source=EXCLUDED.source,measures=CASE WHEN ${f.measures===undefined} AND diet_foods.basis_unit=EXCLUDED.basis_unit THEN diet_foods.measures ELSE EXCLUDED.measures END,archived=false,updated_at=now()`;
  selectedFoodId=f.id;
 }
 if(v.action==='catalogFood'){
  const [food]=await sql`SELECT id FROM diet_foods WHERE user_id='diet-catalog' AND catalog_key=${v.id} AND NOT archived`;
  if(!food)return reply({error:'Alimento indisponível.'},400);
  let [saved]=await sql`INSERT INTO diet_foods(user_id,id,catalog_key,category,name,preparation,basis_unit,basis_quantity,energy_kcal,protein_g,carbs_g,fat_g,source,measures)
   SELECT ${id},id,catalog_key,category,name,preparation,basis_unit,basis_quantity,energy_kcal,protein_g,carbs_g,fat_g,source,measures FROM diet_foods WHERE user_id='diet-catalog' AND catalog_key=${v.id}
   ON CONFLICT DO NOTHING RETURNING id`;
  if(!saved)[saved]=await sql`UPDATE diet_foods d SET archived=false
   FROM diet_foods c WHERE d.user_id=${id} AND c.user_id='diet-catalog' AND c.catalog_key=${v.id}
   AND (d.catalog_key=c.catalog_key OR (NOT d.archived AND translate(lower(btrim(d.name)), 'áàãâäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc')=translate(lower(btrim(c.name)), 'áàãâäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc') AND d.preparation=c.preparation))
   AND d.id=(SELECT x.id FROM diet_foods x WHERE x.user_id=${id}
    AND (x.catalog_key=c.catalog_key OR (NOT x.archived AND translate(lower(btrim(x.name)), 'áàãâäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc')=translate(lower(btrim(c.name)), 'áàãâäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc') AND x.preparation=c.preparation))
    ORDER BY (x.catalog_key IS NOT NULL) DESC,x.id LIMIT 1) RETURNING d.id`;
  if(!saved)return reply({error:'Alimento já cadastrado com outra identificação.'},409);
  selectedFoodId=saved.id;
 }
 if(v.action==='archiveFood')await sql`UPDATE diet_foods SET archived=true,updated_at=now() WHERE user_id=${id} AND id=${v.id}::uuid`;
 if(v.action==='publish'){
  const p=v.plan;if(p.effectiveFrom<today)return reply({error:'A vigência não pode começar no passado.'},400);
  const duplicate=await sql`SELECT plan_id,effective_from::text FROM diet_plan_versions WHERE user_id=${id} AND id=${p.versionId}::uuid`;
  if(duplicate.length){if(duplicate[0].plan_id!==p.planId||duplicate[0].effective_from!==p.effectiveFrom)return reply({error:'Identificador de publicação já utilizado.'},409);return reply(await snapshot(sql,id,q.data))}
  const foodRows=await sql`SELECT * FROM diet_foods WHERE user_id=${id} AND NOT archived`,catalog=new Map(foodRows.map(f=>[f.id,normalizeFood(f)]));
  const trainingIds=[...new Set(p.meals.map(m=>m.schedule.trainingId).filter(Boolean))];
  if(trainingIds.length){const found=await sql`SELECT id FROM training_items WHERE user_id=${id} AND kind='routine' AND id=ANY(${trainingIds}::uuid[])`;if(found.length!==trainingIds.length)return reply({error:'Treino vinculado indisponível.'},400)}
  const groupIds=[...new Set(p.meals.map(m=>m.schedule.routineGroupId).filter(Boolean))];
  if(groupIds.length){const found=await sql`SELECT id FROM routine_groups WHERE user_id=${id} AND NOT deleted AND id=ANY(${groupIds}::uuid[])`;if(found.length!==groupIds.length)return reply({error:'Rotina vinculada indisponível.'},400)}
  const meals=[],items=[];
  for(const [position,m] of p.meals.entries()){
   const mealId=crypto.randomUUID();meals.push({id:mealId,name:m.name,position,schedule_type:m.schedule.type,meal_time:m.schedule.type==='fixed'?m.schedule.time:null,training_id:m.schedule.trainingId??null,routine_group_id:m.schedule.routineGroupId??null,offset_seconds:m.schedule.offsetSeconds??null});
   for(const [position,i] of m.items.entries()){
    const f=catalog.get(i.foodId);if(!f)return reply({error:'Alimento não encontrado ou arquivado.'},400);
    let nutrients;try{nutrients=portionNutrients(f,i.quantity,i.unit)}catch{return reply({error:'Confira as unidades dos alimentos.'},400)}
    if(Object.values(nutrients).some(n=>n!==null&&n>999999999))return reply({error:'Porção nutricional fora do limite.'},400);
    const factor=i.unit!==f.basis_unit?f.measures?.[i.unit]:null;
    const quantity=factor==null?i.quantity:Math.round(i.quantity*factor*1000)/1000;
    if(quantity<=0||quantity>100000)return reply({error:'Quantidade fora do limite.'},400);
    items.push({id:crypto.randomUUID(),meal_id:mealId,food_id:f.id,position,quantity,unit:factor==null?i.unit:f.basis_unit,food_name:f.name,preparation:f.preparation,...nutrients});
   }
  }
  // Publication and day assignments are atomic. A version is never updated.
  // Serialize publications and completion changes per account using an advisory lock.
  await sql.transaction([
   sql`SELECT pg_advisory_xact_lock(hashtextextended(${id},81008))`,
   sql`INSERT INTO diet_plans(user_id,id) VALUES(${id},${p.planId}::uuid) ON CONFLICT DO NOTHING`,
   sql`INSERT INTO diet_plan_versions(user_id,id,plan_id,name,effective_from) SELECT ${id},${p.versionId}::uuid,${p.planId}::uuid,${p.name},${p.effectiveFrom}::date WHERE NOT EXISTS (SELECT 1 FROM diet_logs WHERE user_id=${id} AND completed AND log_date>=${p.effectiveFrom}::date AND extract(isodow from log_date)::int=ANY(${p.weekdays}::int[])) AND NOT EXISTS (SELECT 1 FROM diet_consumption WHERE user_id=${id} AND meal_id IS NOT NULL AND log_date>=${p.effectiveFrom}::date AND extract(isodow from log_date)::int=ANY(${p.weekdays}::int[]))`,
   sql`INSERT INTO diet_meals(user_id,id,version_id,name,position,schedule_type,meal_time,training_id,routine_group_id,offset_seconds) SELECT ${id},x.id,${p.versionId}::uuid,x.name,x.position,x.schedule_type,x.meal_time,x.training_id,x.routine_group_id,x.offset_seconds FROM jsonb_to_recordset(${JSON.stringify(meals)}::jsonb) AS x(id uuid,name text,position int,schedule_type text,meal_time time,training_id uuid,routine_group_id uuid,offset_seconds int)`,
   sql`INSERT INTO diet_meal_items(user_id,id,meal_id,food_id,position,quantity,unit,food_name,preparation,energy_kcal,protein_g,carbs_g,fat_g) SELECT ${id},x.id,x.meal_id,x.food_id,x.position,x.quantity,x.unit,x.food_name,x.preparation,x.energy_kcal,x.protein_g,x.carbs_g,x.fat_g FROM jsonb_to_recordset(${JSON.stringify(items)}::jsonb) AS x(id uuid,meal_id uuid,food_id uuid,position int,quantity numeric,unit text,food_name text,preparation text,energy_kcal numeric,protein_g numeric,carbs_g numeric,fat_g numeric)`,
   sql`INSERT INTO diet_schedule(user_id,weekday,effective_from,version_id) SELECT ${id},d,${p.effectiveFrom}::date,${p.versionId}::uuid FROM unnest(${p.weekdays}::int[]) AS d`
  ]);
 }
 if(v.action==='complete'){
  if(v.date>today)return reply({error:'Não é possível confirmar uma refeição futura.'},400);
  const revision=v.operationId||crypto.randomUUID();
  const [,rows]=await sql.transaction([
   sql`SELECT pg_advisory_xact_lock(hashtextextended(${id},81008))`,
   sql`INSERT INTO diet_logs(user_id,meal_id,log_date,completed,sync_revision) SELECT ${id},m.id,${v.date}::date,${v.completed},${revision}::uuid FROM diet_meals m WHERE m.user_id=${id} AND m.id=${v.mealId}::uuid AND m.version_id=(SELECT version_id FROM diet_schedule WHERE user_id=${id} AND weekday=${weekday(v.date)} AND effective_from<=${v.date}::date ORDER BY effective_from DESC LIMIT 1) AND NOT EXISTS (SELECT 1 FROM diet_consumption WHERE user_id=${id} AND meal_id=m.id AND log_date=${v.date}::date) AND (${!v.operationId} OR ${v.baseRevision??null}::uuid IS NOT DISTINCT FROM (SELECT sync_revision FROM diet_logs WHERE user_id=${id} AND meal_id=m.id AND log_date=${v.date}::date) OR ${revision}::uuid=(SELECT sync_revision FROM diet_logs WHERE user_id=${id} AND meal_id=m.id AND log_date=${v.date}::date)) ON CONFLICT(user_id,meal_id,log_date) DO UPDATE SET completed=EXCLUDED.completed,recorded_at=now(),sync_revision=EXCLUDED.sync_revision RETURNING meal_id`
  ]);if(!rows.length)return reply({error:'Esta refeição mudou no servidor ou possui consumo personalizado. Atualize o diário.'},409)
 }
 return reply({...await snapshot(sql,id,q.data),selectedFoodId});
 }catch(e){if(e.code==='23505')return reply({error:e.constraint?.startsWith('diet_foods_active_')?'Este alimento já está cadastrado.':'Já existe um plano com essa vigência em um dos dias. Escolha outra data.'},409);if(e.code==='23503')return reply({error:'Há registros que precisam ser preservados. Escolha uma data futura.'},409);console.error('diet POST',e.code||e.name);return reply({error:'Não foi possível salvar a dieta.'},503)}}
