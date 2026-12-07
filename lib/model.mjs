export const types={weight:{label:'Peso e repetições',fields:['kg','reps']},body:{label:'Peso corporal',fields:['reps']},added:{label:'Peso corporal com carga',fields:['kg','reps']},assisted:{label:'Peso corporal assistido',fields:['kg','reps']},time:{label:'Duração',fields:['seconds']},weight_time:{label:'Peso e duração',fields:['kg','seconds']},distance_time:{label:'Distância e duração',fields:['distance','seconds']},weight_distance:{label:'Peso e distância',fields:['kg','distance']}};
export const modalities=['Musculação','HYROX','Cardio','Boxer'];
export const weekdays=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
export const fmtTime=n=>{n=Math.max(0,Math.floor(Number(n)||0));return [Math.floor(n/3600),Math.floor(n%3600/60),n%60].map(v=>String(v).padStart(2,'0')).join(':')};
export function parseTime(value){const s=String(value).trim();if(!s)return null;let a;if(/^\d{1,6}$/.test(s))a=s.padStart(6,'0').match(/../g).map(Number);else if(/^\d{1,2}:\d{2}:\d{2}$/.test(s))a=s.split(':').map(Number);else return null;if(a[1]>59||a[2]>59)return null;return a[0]*3600+a[1]*60+a[2]}
export function parseNumber(v,integer=false){const s=String(v).trim().replace(',','.');if(!/^\d+(?:\.\d+)?$/.test(s))return null;const n=Number(s);return Number.isFinite(n)&&n<=100000&&(!integer||Number.isInteger(n)&&n>0)?n:null}
export function validMetrics(type,values){return !!types[type]&&types[type].fields.every(k=>Number.isFinite(values[k])&&(k==='kg'?values[k]>=0:values[k]>0)&&(k==='seconds'||k==='reps'?Number.isInteger(values[k]):true))}
export function stats(exercises){let done=0,total=0,volume=0;for(const e of exercises){for(const s of e.sets){total++;if(!s.done)continue;done++;if(e.type==='weight'&&validMetrics(e.type,s.values))volume+=s.values.kg*s.values.reps}}return {done,total,volume:Math.round(volume*100)/100}}
export const normalizeName=s=>s.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
export const uid=()=>crypto.randomUUID();
export const newSet=()=>({id:uid(),target:{},values:{},done:false});
export function newExercise(name,type='weight'){return {id:uid(),name,type,unit:'m',rest:type==='weight'?90:0,sets:[newSet()]}}
export function newRoutine(){return {name:'',modality:'Musculação',days:[],time:'12:00',exercises:[]}}
export function startWorkout(routine){return {name:routine.name||'Treino',modality:routine.modality,days:[],time:'12:00',routineId:null,startedAt:Date.now(),endedAt:0,restUntil:0,exercises:structuredClone(routine.exercises).map(e=>({...e,sets:e.sets.map(s=>({...s,values:{},done:false}))}))}}
export function previousSet(history,e,index){for(const item of history){const prev=item.payload.exercises.find(x=>normalizeName(x.name)===normalizeName(e.name)&&x.type===e.type&&x.unit===e.unit);const set=prev?.sets[index];if(set?.done)return set.values}return null}
