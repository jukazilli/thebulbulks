// Source: jukazilli/Dieta public/app.js, V1/V2. Meal totals are source-level estimates, not ingredient nutrition.
export const FIRST='2026-11-30',V2='2026-12-06',V2_WEEK='2026-12-07';
export const foods=[
 ['eggsBoiled','Ovo cozido','prepared','unit',true],['eggsScrambled','Ovo mexido sem óleo','prepared','unit',false],['egg','Ovo para panqueca','raw','unit',false],
 ['sweet','Batata-doce assada','prepared','g',true],['milk','Leite integral','packaged','ml',false],['oats','Aveia','raw','g',false],['banana','Banana sem casca','raw','g',false],
 ['chicken','Peito de frango','prepared','g',true],['potato','Batata inglesa','prepared','g',true],['oil','Óleo ou azeite','raw','g',false],['carrot','Cenoura cozida','prepared','g',true]
].map(([key,name,preparation,basis_unit,batch])=>({key,name,preparation,basis_unit,batch}));
const meal=(name,time,energy,protein,items,note=null)=>({name,time,energy,protein,items,note});
export const plans=[
 {name:'Dieta V1',from:FIRST,meals:[
 meal('Café da manhã','07:00:00',234,19,[['eggsBoiled',3]]),
 meal('Pré-treino','10:00:00',270,6,[['sweet',300]]),
 meal('Pós-treino',null,424,16,[['milk',300],['oats',40],['banana',100]],'Após o treino'),
 meal('Almoço','15:30:00',764,83,[['chicken',250],['potato',300],['oil',10]]),
 meal('Jantar','19:30:00',391,45,[['eggsBoiled',2],['chicken',100],['carrot',200]])]},
 {name:'Dieta V2',from:V2,meals:[
 meal('Café da manhã','07:00:00',216,19,[['eggsScrambled',3]]),
 meal('Pré-treino','10:00:00',270,5,[['sweet',300]]),
 meal('Pós-treino',null,394,20,[['egg',2],['banana',100],['oats',40]],'Após o treino'),
 meal('Almoço','15:30:00',659,84,[['chicken',250],['potato',300]]),
 meal('Jantar','19:30:00',369,46,[['eggsScrambled',2],['chicken',100],['carrot',200]])]}
];
const baseGroceries=[
 ['Peito de frango cru',3.3,'kg',5940,'raw'],['Ovos',35,'unit',2450,null],['Batata-doce',2.5,'kg',875,null],['Batata inglesa',2.4,'kg',960,null],['Cenoura',1.6,'kg',640,null],['Leite integral',2.1,'l',1050,null],['Aveia',280,'g',420,null],['Banana',7,'unit',500,null],['Óleo e temperos',null,'unit',300,null]
];
export function legacyGroceries(week){return baseGroceries.map((r,index)=>({index,name:r[0],quantity:r[1],unit:r[2],estimated_cents:r[3],preparation:r[4],quantity_note:r[1]==null?'Consumo semanal':null})).filter(r=>week<V2_WEEK||![5,8].includes(r.index)).map(r=>week>=V2_WEEK&&r.index===1?{...r,quantity:49,estimated_cents:3430}:r)}
export function legacyTasks(week,slot){
 const n=slot===0?3:4,v2=week>=V2_WEEK;
 return [
 [v2?'Separar ovos para mexer e fazer panquecas':'Cozinhar os ovos',n*(v2?7:5),'unit'],
 ['Preparar o frango',350*n,'g'],['Assar a batata-doce',300*n,'g'],['Cozinhar a batata inglesa',300*n,'g'],['Cozinhar a cenoura',200*n,'g'],
 ['Separar as marmitas de almoço',n,'serving'],[v2?'Separar jantar e panquecas ('+n+' porções + '+n+' panquecas; '+40*n+' g de aveia, '+n+' bananas)':'Separar as porções do jantar',n,'serving'],
 ['Refrigerar e congelar as porções ('+n+' dias)',null,null]
 ].map(([name,quantity,unit],index)=>({index,name,quantity,unit}));
}
