import {z} from 'zod';
import {units,validDate,validTime} from './diet-model.mjs';
import {rangeDays} from './diet-logistics.mjs';
const uuid=z.string().uuid(),date=z.string().refine(validDate),name=z.string().trim().min(1).max(150);
const decimal=(min,max,scale=3)=>z.number().finite().min(min).max(max).refine(n=>Math.abs(n*10**scale-Math.round(n*10**scale))<0.001);
const cents=z.number().int().min(0).max(999999900).nullable();
const quantity=decimal(0.001,100000000);
const priceQuantity=decimal(0.001,100000);
export const logisticsQuery=z.object({week:date.refine(s=>new Date(s+'T00:00:00Z').getUTCDay()===1)});
export const logisticsMutation=z.discriminatedUnion('action',[
 z.object({action:z.literal('settings'),foodId:uuid,yield_percent:decimal(0.01,100,2).nullable(),price_cents:cents,price_quantity:priceQuantity.nullable(),batch_prepared:z.boolean()}).strict(),
 z.object({action:z.literal('generate'),id:uuid}).strict(),
 z.object({action:z.literal('budget'),cents}).strict(),
 z.object({action:z.literal('shoppingItem'),id:uuid,name,quantity,unit:z.enum(units),estimated_cents:cents,actual_cents:cents,purchased:z.boolean()}).strict(),
 z.object({action:z.literal('removeItem'),id:uuid}).strict(),
 z.object({action:z.literal('toggleShopping'),id:uuid,purchased:z.boolean()}).strict(),
 z.object({action:z.literal('assemble'),batchId:uuid,id:uuid,assembled:z.number().int().min(0).max(14)}).strict(),
 z.object({action:z.literal('finalize')}).strict(),
 z.object({action:z.literal('batch'),id:uuid,name,prep_date:date,prep_time:z.string().refine(validTime).nullable(),duration_seconds:z.number().int().min(0).max(3599999).nullable(),covers_from:date,covers_to:date}).strict(),
 z.object({action:z.literal('task'),batchId:uuid,id:uuid,name,quantity:quantity.nullable(),unit:z.enum(units).nullable(),completed:z.boolean()}).strict(),
 z.object({action:z.literal('removeTask'),batchId:uuid,id:uuid}).strict()
]).superRefine((v,ctx)=>{
 if(v.action==='settings'&&((v.price_cents===null)!==(v.price_quantity===null)))ctx.addIssue({code:'custom',message:'Informe o preço e sua quantidade de referência.'});
 if(v.action==='batch'){try{rangeDays(v.covers_from,v.covers_to);if(v.prep_date>v.covers_from)throw Error()}catch{ctx.addIssue({code:'custom',message:'Confira o período de cobertura (até 14 dias) e a data do preparo.'})}}
 if(v.action==='task'&&((v.quantity===null)!==(v.unit===null)))ctx.addIssue({code:'custom',message:'Informe quantidade e unidade juntas.'});
});
