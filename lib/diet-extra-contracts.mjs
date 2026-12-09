import {z} from 'zod';
import {units,validDate} from './diet-model.mjs';
const id=z.string().uuid(),date=z.string().refine(validDate),name=z.string().trim().min(1).max(150);
const decimal=z.number().finite().min(0.001).max(100000).refine(n=>Math.abs(n*1000-Math.round(n*1000))<0.0001);
const item=z.object({foodId:id,quantity:decimal,unit:z.enum(units)}).strict();
export const extraMutation=z.discriminatedUnion('action',[
 z.object({action:z.literal('target'),effective_from:date,energy_kcal:decimal.nullable(),protein_g:decimal.nullable(),carbs_g:decimal.nullable(),fat_g:decimal.nullable()}).strict(),
 z.object({action:z.literal('recipe'),id,name,servings:z.number().int().min(1).max(1000),duration_seconds:z.number().int().min(0).max(3599999).nullable(),instructions:z.string().max(5000),items:z.array(item).min(1).max(40)}).strict(),
 z.object({action:z.literal('archiveRecipe'),id}).strict(),
 z.object({action:z.literal('consume'),id,mealId:id.nullable(),date,name,recipe:z.object({id,servings:decimal}).strict().optional(),items:z.array(item.extend({snapshotId:id.optional(),previousPosition:z.number().int().min(0).max(39).optional()}).refine(i=>!(i.snapshotId&&i.previousPosition!==undefined))).min(1).max(40)}).strict(),
 z.object({action:z.literal('removeConsumption'),id,date}).strict()
]);