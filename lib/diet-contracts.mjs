import {z} from 'zod';
import {validDate,validTime,units} from './diet-model.mjs';
const uuid=z.string().uuid();
const date=z.string().refine(validDate,'Data inválida.');
const decimal=(min,max)=>z.number().finite().min(min).max(max).refine(n=>Math.abs(n*1000-Math.round(n*1000))<0.0001,'Use até três casas decimais.');
const name=z.string().trim().min(1).max(150);
const nutrient=decimal(0,100000).nullable();
export const foodSchema=z.object({id:uuid,name,preparation:z.enum(['raw','prepared','packaged']),basis_unit:z.enum(['g','ml','unit','serving']),basis_quantity:decimal(0.001,100000),energy_kcal:nutrient,protein_g:nutrient,carbs_g:nutrient,fat_g:nutrient,source:z.string().trim().max(200),measures:z.object({g:decimal(0.001,100000).optional(),unit:decimal(0.001,100000).optional(),serving:decimal(0.001,100000).optional()}).strict().optional()}).strict();
const schedule=z.discriminatedUnion('type',[
 z.object({type:z.literal('fixed'),time:z.string().refine(validTime)}).strict(),
 z.object({type:z.literal('flexible')}).strict(),
 z.object({type:z.literal('before_workout'),trainingId:uuid.optional(),routineGroupId:uuid.optional(),offsetSeconds:z.number().int().min(0).max(86400)}).strict(),
 z.object({type:z.literal('after_workout'),trainingId:uuid.optional(),routineGroupId:uuid.optional(),offsetSeconds:z.number().int().min(0).max(86400)}).strict()
]);
const meal=z.object({name,schedule,items:z.array(z.object({foodId:uuid,quantity:decimal(0.001,100000),unit:z.enum(units)}).strict()).min(1).max(40)}).strict().refine(m=>!['before_workout','after_workout'].includes(m.schedule.type)||(Boolean(m.schedule.trainingId)!==Boolean(m.schedule.routineGroupId)),'Informe treino ou rotina vinculada.');
export const planSchema=z.object({planId:uuid,versionId:uuid,name,effectiveFrom:date,weekdays:z.array(z.number().int().min(1).max(7)).min(1).max(7).refine(a=>new Set(a).size===a.length),meals:z.array(meal).min(1).max(20)}).strict();
export const mutationSchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('food'),food:foodSchema}).strict(),
 z.object({action:z.literal('catalogFood'),id:z.number().int().positive().max(1000),measure:z.enum(['g','unit','serving'])}).strict(),
 z.object({action:z.literal('archiveFood'),id:uuid}).strict(),
 z.object({action:z.literal('publish'),plan:planSchema}).strict(),
 z.object({action:z.literal('complete'),mealId:uuid,date,completed:z.boolean(),operationId:uuid.optional(),baseRevision:uuid.nullable().optional()}).strict()
]).refine(v=>v.action!=='complete'||(v.operationId!==undefined)===(v.baseRevision!==undefined));
export const dayQuery=z.object({day:date,zone:z.string().max(100).refine(v=>{try{new Intl.DateTimeFormat('en',{timeZone:v});return true}catch{return false}}),version:uuid.optional()});
