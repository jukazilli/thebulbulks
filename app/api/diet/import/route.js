import {auth} from '../../../../lib/auth';
import {neon} from '@neondatabase/serverless';
import {z} from 'zod';
import {foods,plans,FIRST,V2,legacyGroceries,legacyTasks} from '../../../../lib/diet-legacy.mjs';
import {validDate,addDays,monday,civilDate} from '../../../../lib/diet-model.mjs';
export const dynamic='force-dynamic';
const reply=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'private, no-store'}});
const week=z.string().refine(d=>validDate(d)&&monday(d)===d&&d>=FIRST);
const check=z.object({week_start:week,section:z.enum(['meals','shopping','batch']),item:z.string(),checked:z.boolean()}).strict().refine(c=>({meals:/^[0-6]-[0-4]$/,shopping:/^[0-8]$/,batch:/^[01]-[0-7]$/}[c.section]).test(c.item));
const price=z.object({week_start:week,item:z.string().regex(/^[0-8]$/),price:z.number().finite().min(0).max(99999).refine(n=>Math.abs(n*100-Math.round(n*100))<0.0001)}).strict();
const schema=z.object({confirmed:z.literal(true),history:z.object({format:z.literal('minha-dieta-v2-export'),checks:z.array(check).max(10000),prices:z.array(price).max(3000)}).strict()}).strict();
const uid=()=>crypto.randomUUID();
export async function POST(req){try{
 const origin=req.headers.get('origin');if(origin&&origin!==new URL(req.url).origin)return reply({error:'Origem inválida.'},403);
 const {data}=await auth.getSession(),id=data?.user?.id;if(!id||req.headers.get('x-bulbulks-account')!==id)return reply({error:'Entre novamente.'},401);
 const raw=await req.text();if(raw.length>1000000)return reply({error:'Arquivo muito grande.'},413);
 let parsed;try{parsed=schema.safeParse(JSON.parse(raw))}catch{return reply({error:'Arquivo inválido.'},400)}
 if(!parsed.success)return reply({error:'Formato do histórico inválido.'},400);
 const history=parsed.data.history,today=civilDate(new Date(),'America/Sao_Paulo'),currentWeek=monday(today);
 if([...history.checks,...history.prices].some(r=>r.week_start>currentWeek))return reply({error:'O histórico contém semana futura.'},400);
 if(history.checks.some(r=>r.section==='meals'&&r.checked&&addDays(r.week_start,Number(r.item[0]))>today))return reply({error:'O histórico contém consumo futuro.'},400);
 const sql=neon(process.env.DATABASE_URL);
 // Imports never overwrite user-created plans or existing history. Same-account advisory lock protects publication.
 const catalog=foods.map(f=>({...f,id:uid()})),byKey=new Map(catalog.map(f=>[f.key,f]));
 const versions=plans.map(p=>({...p,plan_id:uid(),id:uid(),meals:p.meals.map(m=>({...m,id:uid()}))}));
 const mealRows=versions.flatMap(p=>p.meals.map((m,position)=>({id:m.id,version_id:p.id,name:m.name,position,meal_time:m.time,schedule_type:m.time?'fixed':'flexible',legacy_energy_kcal:m.energy,legacy_protein_g:m.protein,schedule_note:m.note})));
 const itemRows=versions.flatMap(p=>p.meals.flatMap(m=>m.items.map(([key,quantity],position)=>{const f=byKey.get(key);return {id:uid(),meal_id:m.id,food_id:f.id,position,quantity,unit:f.basis_unit,food_name:f.name,preparation:f.preparation}})));
 const checks=new Map(history.checks.map(c=>[c.week_start+'|'+c.section+'|'+c.item,c.checked]));
 const prices=new Map(history.prices.map(c=>[c.week_start+'|'+c.item,Math.round(c.price*100)]));
 const weeks=[...new Set([...history.checks.map(c=>c.week_start),...history.prices.map(c=>c.week_start),currentWeek])].sort();
 const logRows=[];for(const [key,checked] of checks){const [w,section,item]=key.split('|');if(section!=='meals'||!checked)continue;const [d,i]=item.split('-').map(Number),date=addDays(w,d),p=versions[date>=V2?1:0];logRows.push({meal_id:p.meals[i].id,log_date:date})}
 const lists=weeks.map(week_start=>({id:uid(),week_start}));
 const groceries=lists.flatMap(l=>legacyGroceries(l.week_start).map(g=>({...g,id:uid(),list_id:l.id,purchased:checks.get(l.week_start+'|shopping|'+g.index)===true,estimated_cents:prices.get(l.week_start+'|'+g.index)??g.estimated_cents})));
 const batches=weeks.flatMap(w=>[0,1].map(slot=>({id:uid(),week:w,slot,name:slot?'Preparo de quarta-feira':'Preparo de domingo',prep_date:addDays(w,slot?2:-1),covers_from:addDays(w,slot?3:0),covers_to:addDays(w,slot?6:2)})));
 const tasks=batches.flatMap(b=>legacyTasks(b.week,b.slot).map(t=>({...t,id:uid(),batch_id:b.id,completed:checks.get(b.week+'|batch|'+b.slot+'-'+t.index)===true})));
 const portions=batches.flatMap(b=>{const counts=new Map();for(let date=b.covers_from;date<=b.covers_to;date=addDays(date,1)){const p=versions[date>=V2?1:0];for(const m of p.meals.filter(m=>m.name==='Almoço'||m.name==='Jantar'))counts.set(m.id,(counts.get(m.id)||0)+1)}
 return [...counts].map(([meal_id,portions])=>{const m=mealRows.find(m=>m.id===meal_id);return {id:uid(),batch_id:b.id,meal_id,name:m.name,portions,assembled:0,ingredients:itemRows.filter(i=>i.meal_id===meal_id).map(i=>({food_id:i.food_id,name:i.food_name,quantity:i.quantity,unit:i.unit,batch_prepared:catalog.find(f=>f.id===i.food_id)?.batch===true}))}})});
 const recipe=uid(),importId=uid();
 // Claim import once; failed constraints roll back every write. Gate every write through marker and existing-data guard.
 const [,claim]=await sql.transaction([
 sql`SELECT pg_advisory_xact_lock(hashtextextended(${id},81008))`,
 sql`INSERT INTO diet_legacy_imports(user_id,source_version,import_id) SELECT ${id},'minha-dieta-v2',${importId}::uuid WHERE NOT EXISTS(SELECT 1 FROM diet_plans WHERE user_id=${id}) AND NOT EXISTS(SELECT 1 FROM diet_foods WHERE user_id=${id}) AND NOT EXISTS(SELECT 1 FROM diet_consumption WHERE user_id=${id}) AND NOT EXISTS(SELECT 1 FROM diet_shopping_lists WHERE user_id=${id}) AND NOT EXISTS(SELECT 1 FROM diet_prep_batches WHERE user_id=${id}) AND NOT EXISTS(SELECT 1 FROM diet_recipes WHERE user_id=${id}) AND NOT EXISTS(SELECT 1 FROM diet_targets WHERE user_id=${id}) ON CONFLICT(user_id) DO NOTHING RETURNING user_id`,
 sql`INSERT INTO diet_foods(user_id,id,name,preparation,basis_unit,basis_quantity,source) SELECT ${id},x.id,x.name,x.preparation,x.basis_unit,CASE WHEN x.basis_unit='unit' THEN 1 ELSE 100 END,'Minha Dieta: composição nutricional por refeição' FROM jsonb_to_recordset(${JSON.stringify(catalog)}::jsonb) AS x(id uuid,name text,preparation text,basis_unit text) WHERE EXISTS(SELECT 1 FROM diet_legacy_imports WHERE user_id=${id} AND import_id=${importId}::uuid)`,
 sql`INSERT INTO diet_purchase_settings(user_id,food_id,batch_prepared) SELECT ${id},x.id,x.batch FROM jsonb_to_recordset(${JSON.stringify(catalog)}::jsonb) AS x(id uuid,batch boolean) JOIN diet_foods f ON f.user_id=${id} AND f.id=x.id`,
 sql`INSERT INTO diet_plans(user_id,id) SELECT ${id},x.plan_id FROM jsonb_to_recordset(${JSON.stringify(versions)}::jsonb) AS x(plan_id uuid) WHERE EXISTS(SELECT 1 FROM diet_legacy_imports WHERE user_id=${id} AND import_id=${importId}::uuid)`,
 sql`INSERT INTO diet_plan_versions(user_id,id,plan_id,name,effective_from) SELECT ${id},x.id,x.plan_id,x.name,x."from" FROM jsonb_to_recordset(${JSON.stringify(versions)}::jsonb) AS x(id uuid,plan_id uuid,name text,"from" date) JOIN diet_plans p ON p.user_id=${id} AND p.id=x.plan_id`,
 sql`INSERT INTO diet_schedule(user_id,weekday,effective_from,version_id) SELECT ${id},d,x."from",x.id FROM jsonb_to_recordset(${JSON.stringify(versions)}::jsonb) AS x(id uuid,"from" date) JOIN diet_plan_versions p ON p.user_id=${id} AND p.id=x.id CROSS JOIN generate_series(1,7) d`,
 sql`INSERT INTO diet_meals(user_id,id,version_id,name,position,meal_time,schedule_type,legacy_energy_kcal,legacy_protein_g,schedule_note) SELECT ${id},x.id,x.version_id,x.name,x.position,x.meal_time,x.schedule_type,x.legacy_energy_kcal,x.legacy_protein_g,x.schedule_note FROM jsonb_to_recordset(${JSON.stringify(mealRows)}::jsonb) AS x(id uuid,version_id uuid,name text,position int,meal_time time,schedule_type text,legacy_energy_kcal numeric,legacy_protein_g numeric,schedule_note text) JOIN diet_plan_versions p ON p.user_id=${id} AND p.id=x.version_id`,
 sql`INSERT INTO diet_meal_items(user_id,id,meal_id,food_id,position,quantity,unit,food_name,preparation) SELECT ${id},x.id,x.meal_id,x.food_id,x.position,x.quantity,x.unit,x.food_name,x.preparation FROM jsonb_to_recordset(${JSON.stringify(itemRows)}::jsonb) AS x(id uuid,meal_id uuid,food_id uuid,position int,quantity numeric,unit text,food_name text,preparation text) JOIN diet_meals m ON m.user_id=${id} AND m.id=x.meal_id`,
 sql`INSERT INTO diet_logs(user_id,meal_id,log_date,completed) SELECT ${id},x.meal_id,x.log_date,true FROM jsonb_to_recordset(${JSON.stringify(logRows)}::jsonb) AS x(meal_id uuid,log_date date) JOIN diet_meals m ON m.user_id=${id} AND m.id=x.meal_id`,
 sql`INSERT INTO diet_shopping_lists(user_id,id,week_start) SELECT ${id},x.id,x.week_start FROM jsonb_to_recordset(${JSON.stringify(lists)}::jsonb) AS x(id uuid,week_start date) WHERE EXISTS(SELECT 1 FROM diet_legacy_imports WHERE user_id=${id} AND import_id=${importId}::uuid)`,
 sql`INSERT INTO diet_shopping_items(user_id,id,list_id,name,unit,quantity,quantity_note,preparation,estimated_cents,purchased,derived) SELECT ${id},x.id,x.list_id,x.name,x.unit,x.quantity,x.quantity_note,x.preparation,x.estimated_cents,x.purchased,false FROM jsonb_to_recordset(${JSON.stringify(groceries)}::jsonb) AS x(id uuid,list_id uuid,name text,unit text,quantity numeric,quantity_note text,preparation text,estimated_cents bigint,purchased boolean) JOIN diet_shopping_lists l ON l.user_id=${id} AND l.id=x.list_id`,
 sql`INSERT INTO diet_prep_batches(user_id,id,name,prep_date,covers_from,covers_to) SELECT ${id},x.id,x.name,x.prep_date,x.covers_from,x.covers_to FROM jsonb_to_recordset(${JSON.stringify(batches)}::jsonb) AS x(id uuid,name text,prep_date date,covers_from date,covers_to date) WHERE EXISTS(SELECT 1 FROM diet_legacy_imports WHERE user_id=${id} AND import_id=${importId}::uuid)`,
 sql`INSERT INTO diet_prep_tasks(user_id,id,batch_id,name,quantity,unit,completed) SELECT ${id},x.id,x.batch_id,x.name,x.quantity,x.unit,x.completed FROM jsonb_to_recordset(${JSON.stringify(tasks)}::jsonb) AS x(id uuid,batch_id uuid,name text,quantity numeric,unit text,completed boolean) JOIN diet_prep_batches b ON b.user_id=${id} AND b.id=x.batch_id`,
 sql`INSERT INTO diet_prep_portions(user_id,batch_id,id,meal_id,name,portions,ingredients) SELECT ${id},x.batch_id,x.id,x.meal_id,x.name,x.portions,x.ingredients FROM jsonb_to_recordset(${JSON.stringify(portions)}::jsonb) AS x(batch_id uuid,id uuid,meal_id uuid,name text,portions int,ingredients jsonb) JOIN diet_prep_batches b ON b.user_id=${id} AND b.id=x.batch_id`,
 sql`INSERT INTO diet_recipes(user_id,id,name,servings,duration_seconds,instructions) SELECT ${id},${recipe}::uuid,'Panqueca de banana e aveia',1,NULL,'Amasse a banana, misture ovos e aveia e cozinhe dos dois lados em frigideira antiaderente sem óleo.' WHERE EXISTS(SELECT 1 FROM diet_foods WHERE user_id=${id} AND id=${byKey.get('egg').id}::uuid)`,
 sql`INSERT INTO diet_recipe_items(user_id,recipe_id,position,food_id,quantity,unit) SELECT ${id},${recipe}::uuid,x.position,x.food_id,x.quantity,x.unit FROM jsonb_to_recordset(${JSON.stringify(itemRows.filter(i=>i.meal_id===versions[1].meals[2].id))}::jsonb) AS x(position int,food_id uuid,quantity numeric,unit text) JOIN diet_recipes r ON r.user_id=${id} AND r.id=${recipe}::uuid`
 ]);
 if(!claim.length)return reply({error:'A importação exige uma conta sem dados de dieta cadastrados.'},409);
 return reply({ok:true,plans:2,foods:catalog.length,logs:logRows.length,weeks:weeks.length});
 }catch(e){if(e.code==='23505')return reply({error:'Importação já realizada ou dados existentes. Nada foi sobrescrito.'},409);console.error('diet legacy import',e.code||e.name);return reply({error:'Não foi possível importar. Nenhuma alteração parcial foi aplicada.'},503)}}
