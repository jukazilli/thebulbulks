import {auth} from '../../../../lib/auth';
import {neon} from '@neondatabase/serverless';
import {logisticsQuery,logisticsMutation} from '../../../../lib/diet-logistics-contracts.mjs';
import {groupPortions} from '../../../../lib/diet-portions.mjs';
import {addDays,weekday} from '../../../../lib/diet-model.mjs';
import {aggregateIngredients,purchaseSuggestion,baseUnit} from '../../../../lib/diet-logistics.mjs';
export const dynamic='force-dynamic';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
async function account(req){const {data}=await auth.getSession();const id=data?.user?.id;return id&&req.headers.get('x-bulbulks-account')===id?id:null}
const query=req=>logisticsQuery.safeParse({week:new URL(req.url).searchParams.get('week')});
const numeric=(r,keys)=>({...r,...Object.fromEntries(keys.map(k=>[k,r[k]==null?null:Number(r[k])]))});
async function ingredients(sql,id,from,to){
 const rows=await sql`WITH days AS (SELECT d::date AS day FROM generate_series(${from}::date,${to}::date,interval '1 day') d),
 versions AS (SELECT days.day,s.version_id FROM days CROSS JOIN LATERAL (SELECT version_id FROM diet_schedule WHERE user_id=${id} AND weekday=extract(isodow from days.day)::int AND effective_from<=days.day ORDER BY effective_from DESC LIMIT 1) s)
 SELECT i.food_id,i.food_name,i.preparation,i.quantity,i.unit FROM versions v JOIN diet_meals m ON m.user_id=${id} AND m.version_id=v.version_id JOIN diet_meal_items i ON i.user_id=m.user_id AND i.meal_id=m.id`;
 return aggregateIngredients(rows)
}
async function settings(sql,id){const rows=await sql`SELECT f.id AS food_id,f.name,f.preparation,f.basis_unit,f.archived,s.yield_percent,s.price_cents,s.price_quantity,coalesce(s.batch_prepared,false) AS batch_prepared FROM diet_foods f LEFT JOIN diet_purchase_settings s ON s.user_id=f.user_id AND s.food_id=f.id WHERE f.user_id=${id} ORDER BY f.name`;return rows.map(r=>numeric(r,['yield_percent','price_cents','price_quantity']))}
function settingFor(item,map){const s=map.get(item.food_id);return s&&baseUnit(s.basis_unit)===item.unit&&s.preparation===item.preparation?s:null}
async function snapshot(sql,id,week){
 const [foods,lists,batches]=await Promise.all([settings(sql,id),sql`SELECT id,week_start::text,budget_cents,finalized FROM diet_shopping_lists WHERE user_id=${id} AND week_start=${week}::date`,sql`SELECT id,name,prep_date::text,prep_time::text,duration_seconds,covers_from::text,covers_to::text FROM diet_prep_batches WHERE user_id=${id} AND (prep_date BETWEEN ${week}::date AND ${addDays(week,6)}::date OR (covers_from<=${addDays(week,6)}::date AND covers_to>=${week}::date)) ORDER BY prep_date,prep_time,id`]);
 const list=lists[0]?numeric(lists[0],['budget_cents']):null;
 const items=list?await sql`SELECT id,food_id,name,preparation,unit,quantity,quantity_note,estimated_cents,actual_cents,purchased,derived FROM diet_shopping_items WHERE user_id=${id} AND list_id=${list.id}::uuid ORDER BY purchased,name,id`:[];
 const tasks=batches.length?await sql`SELECT id,batch_id,food_id,name,quantity,unit,completed,derived FROM diet_prep_tasks WHERE user_id=${id} AND batch_id=ANY(${batches.map(b=>b.id)}::uuid[]) ORDER BY completed,name,id`:[];
 const portions=batches.length?await sql`SELECT id,batch_id,name,portions,assembled,ingredients FROM diet_prep_portions WHERE user_id=${id} AND batch_id=ANY(${batches.map(b=>b.id)}::uuid[]) ORDER BY name,id`:[];
 const map=new Map(foods.map(f=>[f.food_id,f]));
 const suggestions=list?[]:(await ingredients(sql,id,week,addDays(week,6))).map(i=>purchaseSuggestion(i,settingFor(i,map)));
 return {week,foods,list,items:items.map(r=>numeric(r,['quantity','estimated_cents','actual_cents'])),suggestions,batches:batches.map(b=>({...b,portions:portions.filter(p=>p.batch_id===b.id),tasks:tasks.filter(t=>t.batch_id===b.id).map(t=>numeric(t,['quantity']))}))}
}
export async function GET(req){try{const id=await account(req);if(!id)return reply({error:'Entre novamente.'},401);const q=query(req);if(!q.success)return reply({error:'Semana inválida.'},400);return reply(await snapshot(neon(process.env.DATABASE_URL),id,q.data.week))}catch(e){console.error('diet logistics GET',e.code||e.name);return reply({error:'Não foi possível carregar compras e preparos.'},503)}}
export async function POST(req){try{
 const origin=req.headers.get('origin');if(origin&&origin!==new URL(req.url).origin)return reply({error:'Origem inválida.'},403);
 const id=await account(req);if(!id)return reply({error:'Entre novamente.'},401);const q=query(req);if(!q.success)return reply({error:'Semana inválida.'},400);const week=q.data.week;
 const raw=await req.text();if(raw.length>16000)return reply({error:'Dados muito grandes.'},413);let p;try{p=logisticsMutation.safeParse(JSON.parse(raw))}catch{return reply({error:'Dados inválidos.'},400)}
 if(!p.success)return reply({error:p.error.issues[0]?.message||'Confira os campos.'},400);
 const v=p.data,sql=neon(process.env.DATABASE_URL);
 if(v.action==='settings'){
  const rows=await sql`INSERT INTO diet_purchase_settings(user_id,food_id,yield_percent,price_cents,price_quantity,batch_prepared) SELECT ${id},id,${v.yield_percent},${v.price_cents},${v.price_quantity},${v.batch_prepared} FROM diet_foods WHERE user_id=${id} AND id=${v.foodId}::uuid AND NOT archived AND (${v.yield_percent}::numeric IS NULL OR (preparation='prepared' AND basis_unit='g')) ON CONFLICT(user_id,food_id) DO UPDATE SET yield_percent=EXCLUDED.yield_percent,price_cents=EXCLUDED.price_cents,price_quantity=EXCLUDED.price_quantity,batch_prepared=EXCLUDED.batch_prepared RETURNING food_id`;
  if(!rows.length)return reply({error:'Alimento indisponível ou rendimento incompatível.'},400)
 }
 if(v.action==='generate'){
  const map=new Map((await settings(sql,id)).map(f=>[f.food_id,f]));
  const items=(await ingredients(sql,id,week,addDays(week,6))).map(i=>({...purchaseSuggestion(i,settingFor(i,map)),id:crypto.randomUUID()}));
  if(items.length>2000)return reply({error:'Lista muito grande.'},400);
  // One atomic statement: duplicate generation does not overwrite existing list.
  await sql`WITH created AS (INSERT INTO diet_shopping_lists(user_id,id,week_start) VALUES(${id},${v.id}::uuid,${week}::date) ON CONFLICT(user_id,week_start) DO NOTHING RETURNING id)
   INSERT INTO diet_shopping_items(user_id,id,list_id,food_id,name,preparation,unit,quantity,estimated_cents,derived) SELECT ${id},x.id,c.id,x.food_id,x.name,x.preparation,x.unit,x.quantity,x.estimated_cents,true FROM created c CROSS JOIN jsonb_to_recordset(${JSON.stringify(items)}::jsonb) AS x(id uuid,food_id uuid,name text,preparation text,unit text,quantity numeric,estimated_cents bigint)`;
 }
 if(['budget','shoppingItem','removeItem','finalize','toggleShopping'].includes(v.action)){
  // Row lock serializes mutations with finalization.
  const lock=sql`SELECT id FROM diet_shopping_lists WHERE user_id=${id} AND week_start=${week}::date FOR UPDATE`;
  let op;
  if(v.action==='budget')op=sql`UPDATE diet_shopping_lists SET budget_cents=${v.cents} WHERE user_id=${id} AND week_start=${week}::date AND NOT finalized RETURNING id`;
  if(v.action==='shoppingItem')op=sql`INSERT INTO diet_shopping_items(user_id,id,list_id,name,unit,quantity,estimated_cents,actual_cents,purchased) SELECT ${id},${v.id}::uuid,l.id,${v.name},${v.unit},${v.quantity},${v.estimated_cents},${v.actual_cents},${v.purchased} FROM diet_shopping_lists l WHERE l.user_id=${id} AND l.week_start=${week}::date AND NOT l.finalized ON CONFLICT(user_id,id) DO UPDATE SET name=EXCLUDED.name,unit=EXCLUDED.unit,quantity=EXCLUDED.quantity,estimated_cents=EXCLUDED.estimated_cents,actual_cents=EXCLUDED.actual_cents,purchased=EXCLUDED.purchased WHERE diet_shopping_items.list_id=EXCLUDED.list_id AND (NOT diet_shopping_items.derived OR (diet_shopping_items.unit=EXCLUDED.unit AND diet_shopping_items.name=EXCLUDED.name)) RETURNING id`;
  if(v.action==='toggleShopping')op=sql`UPDATE diet_shopping_items i SET purchased=${v.purchased} FROM diet_shopping_lists l WHERE i.user_id=${id} AND i.id=${v.id}::uuid AND l.user_id=i.user_id AND l.id=i.list_id AND l.week_start=${week}::date AND NOT l.finalized RETURNING i.id`;
  if(v.action==='removeItem')op=sql`DELETE FROM diet_shopping_items i USING diet_shopping_lists l WHERE i.user_id=${id} AND i.id=${v.id}::uuid AND l.user_id=i.user_id AND l.id=i.list_id AND l.week_start=${week}::date AND NOT l.finalized AND NOT i.derived RETURNING i.id`;
  if(v.action==='finalize')op=sql`UPDATE diet_shopping_lists l SET finalized=true WHERE l.user_id=${id} AND l.week_start=${week}::date AND NOT l.finalized RETURNING id`;
  const [,changed]=await sql.transaction([lock,op]);if(!changed.length)return reply({error:'Lista finalizada, inexistente ou item incompatível.'},409);
 }
 if(v.action==='batch'){
  const existing=await sql`SELECT id,covers_from::text,covers_to::text FROM diet_prep_batches WHERE user_id=${id} AND id=${v.id}::uuid`;
  if(existing.length){if(existing[0].covers_from!==v.covers_from||existing[0].covers_to!==v.covers_to)return reply({error:'O período de um lote criado é preservado. Crie outro lote.'},409);
   await sql`UPDATE diet_prep_batches SET name=${v.name},prep_date=${v.prep_date}::date,prep_time=${v.prep_time}::time,duration_seconds=${v.duration_seconds} WHERE user_id=${id} AND id=${v.id}::uuid`
  }else{
   const map=new Map((await settings(sql,id)).map(f=>[f.food_id,f]));const tasks=(await ingredients(sql,id,v.covers_from,v.covers_to)).filter(i=>settingFor(i,map)?.batch_prepared).map(i=>({id:crypto.randomUUID(),food_id:i.food_id,name:'Preparar '+i.name.slice(0,140),quantity:i.quantity,unit:i.unit}));
   const rows=await sql`WITH days AS (SELECT d::date AS day FROM generate_series(${v.covers_from}::date,${v.covers_to}::date,interval '1 day') d), versions AS (SELECT days.day,s.version_id FROM days CROSS JOIN LATERAL (SELECT version_id FROM diet_schedule WHERE user_id=${id} AND weekday=extract(isodow from days.day)::int AND effective_from<=days.day ORDER BY effective_from DESC LIMIT 1) s) SELECT v.day::text,m.id AS meal_id,m.name AS meal_name,i.id AS item_id,i.food_id,i.food_name,i.quantity,i.unit,i.preparation FROM versions v JOIN diet_meals m ON m.user_id=${id} AND m.version_id=v.version_id JOIN diet_meal_items i ON i.user_id=m.user_id AND i.meal_id=m.id ORDER BY v.day,m.position,i.position`;
   const portions=groupPortions(rows).filter(p=>p.ingredients.some(i=>map.get(i.food_id)?.batch_prepared)).map(p=>({...p,id:crypto.randomUUID(),ingredients:p.ingredients.map(i=>({...i,batch_prepared:!!map.get(i.food_id)?.batch_prepared}))}));
   await sql`WITH created AS (INSERT INTO diet_prep_batches(user_id,id,name,prep_date,prep_time,duration_seconds,covers_from,covers_to) VALUES(${id},${v.id}::uuid,${v.name},${v.prep_date}::date,${v.prep_time}::time,${v.duration_seconds},${v.covers_from}::date,${v.covers_to}::date) ON CONFLICT(user_id,id) DO NOTHING RETURNING id), written AS (
   INSERT INTO diet_prep_tasks(user_id,id,batch_id,food_id,name,quantity,unit,derived) SELECT ${id},x.id,c.id,x.food_id,x.name,x.quantity,x.unit,true FROM created c CROSS JOIN jsonb_to_recordset(${JSON.stringify(tasks)}::jsonb) AS x(id uuid,food_id uuid,name text,quantity numeric,unit text) RETURNING id)
   INSERT INTO diet_prep_portions(user_id,batch_id,id,meal_id,name,portions,ingredients) SELECT ${id},c.id,x.id,x.meal_id,x.name,x.portions,x.ingredients FROM created c CROSS JOIN jsonb_to_recordset(${JSON.stringify(portions)}::jsonb) AS x(id uuid,meal_id uuid,name text,portions int,ingredients jsonb)`;
  }
 }
 if(v.action==='assemble'){const rows=await sql`UPDATE diet_prep_portions SET assembled=${v.assembled} WHERE user_id=${id} AND batch_id=${v.batchId}::uuid AND id=${v.id}::uuid AND ${v.assembled}<=portions RETURNING id`;if(!rows.length)return reply({error:'Quantidade de montagem inválida.'},409)}
 if(v.action==='task'){const rows=await sql`INSERT INTO diet_prep_tasks(user_id,id,batch_id,name,quantity,unit,completed) SELECT ${id},${v.id}::uuid,b.id,${v.name},${v.quantity},${v.unit},${v.completed} FROM diet_prep_batches b WHERE b.user_id=${id} AND b.id=${v.batchId}::uuid ON CONFLICT(user_id,id) DO UPDATE SET name=EXCLUDED.name,quantity=EXCLUDED.quantity,unit=EXCLUDED.unit,completed=EXCLUDED.completed WHERE diet_prep_tasks.batch_id=EXCLUDED.batch_id RETURNING id`;if(!rows.length)return reply({error:'Lote ou tarefa indisponível.'},409)}
 if(v.action==='removeTask'){const rows=await sql`DELETE FROM diet_prep_tasks WHERE user_id=${id} AND batch_id=${v.batchId}::uuid AND id=${v.id}::uuid RETURNING id`;if(!rows.length)return reply({error:'Tarefa indisponível.'},409)}
 return reply(await snapshot(sql,id,week));
 }catch(e){console.error('diet logistics POST',e.code||e.name);return reply({error:'Não foi possível salvar compras ou preparos.'},503)}}
