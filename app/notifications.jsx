'use client';
import {createContext,useContext,useEffect,useState,useRef,useCallback,useId} from 'react';
import {ArrowLeft,Bell,Dumbbell,Scale,X} from 'lucide-react';
import './notifications.css';
const Context=createContext(null);
const tz=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
const decodeKey=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
const supported=()=>typeof window!=='undefined'&&'Notification'in window&&'serviceWorker'in navigator&&'PushManager'in window;
async function registration(){const r=await navigator.serviceWorker.getRegistration('/');if(!r?.active)throw Error('O aplicativo ainda está preparando as notificações. Tente novamente.');if(r.waiting||r.installing)throw Error('Há uma atualização do aplicativo. Feche e reabra antes de ativar as notificações.');return r}
async function api(id,body){const r=await fetch('/api/notifications',{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-Bulbulks-Account':id},cache:'no-store',...(body?{body:JSON.stringify(body)}:{})});const j=await r.json();if(!r.ok)throw Error(j.error||'Não foi possível atualizar as notificações.');return j}
const storageKey=id=>'bulbulks:push-choice:'+id;
function localChoice(id){try{return localStorage.getItem(storageKey(id))}catch{return null}}
function remember(id,choice){try{localStorage.setItem(storageKey(id),choice)}catch{}}
async function subscribe(publicKey,pwa){
 if(pwa.ios&&!pwa.installed)throw Error('No iPhone, adicione o aplicativo à Tela de Início e abra por lá para ativar as notificações.');
 if(!supported())throw Error('Este dispositivo ainda não oferece suporte a notificações.');
 if(Notification.permission==='denied')throw Error('Notificações bloqueadas pelo sistema. Libere nas configurações do dispositivo.');
 // Must execute directly in the user's click handler, before any unrelated awaits.
 const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
 if(permission!=='granted')throw Error('Permissão não concedida. Você pode tentar novamente no Perfil.');
 const r=await registration(),key=decodeKey(publicKey);
 let sub=await r.pushManager.getSubscription();
 if(sub){const old=new Uint8Array(sub.options.applicationServerKey||[]);if(old.length!==key.length||old.some((v,i)=>v!==key[i])){await sub.unsubscribe();sub=null}}
 if(!sub)sub=await r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
 return sub;
}
export function useNotifications(){return useContext(Context)}
export async function detachNotifications(id){
 if(!('serviceWorker'in navigator))return;
 const r=await navigator.serviceWorker.getRegistration('/'),sub=await r?.pushManager?.getSubscription();if(!sub)return;
 // Unsubscribe locally even when the server cannot be reached, to prevent cross-account delivery.
 const endpoint=sub.endpoint;let revoked=false;try{revoked=await sub.unsubscribe()}catch{}
 try{await api(id,{action:'detach',endpoint})}catch(e){if(!revoked)throw Error('Não foi possível desvincular as notificações deste aparelho. Tente novamente.')}
}
export function NotificationsProvider({userId,verified,pwa,children}){
 const [data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[local,setLocal]=useState(false),[show,setShow]=useState(false),[syncPending,setSyncPending]=useState(false),[testStatus,setTestStatus]=useState('');
 const lock=useRef(false),active=useRef(true);
 useEffect(()=>{active.current=true;return()=>{active.current=false}},[]);
 const reload=useCallback(async()=>{
  if(!verified||!navigator.onLine||lock.current)return;
  try{
   const d=await api(userId);if(!active.current||lock.current)return;setData(d);
   let sub=null;try{if(supported())sub=await (await navigator.serviceWorker.getRegistration('/'))?.pushManager?.getSubscription()}catch{}
   const choice=localChoice(userId),permitted=!!sub&&Notification.permission==='granted'&&choice==='yes';setLocal(permitted);
   if(!d.preferences.prompted||((d.preferences.training||d.preferences.weighing)&&!permitted&&choice!=='no'))setShow(true);
   if(permitted&&(d.preferences.training||d.preferences.weighing)&&d.available){try{const updated=await api(userId,{action:'attach',timezone:tz(),subscription:sub.toJSON()});if(active.current){setData(updated);setSyncPending(updated.synced===false)}}catch{if(active.current)setSyncPending(true)}}
  }catch(e){if(active.current)setError(e.message)}
 },[userId,verified]);
 useEffect(()=>{reload();const on=()=>{if(document.visibilityState==='visible')reload()};window.addEventListener('online',reload);document.addEventListener('visibilitychange',on);return()=>{window.removeEventListener('online',reload);document.removeEventListener('visibilitychange',on)}},[reload]);
 async function act(operation){
  if(lock.current)return false;lock.current=true;setBusy(true);setError('');
  try{await operation();return true}catch(e){setError(e.message);return false}finally{lock.current=false;if(active.current)setBusy(false)}
 }
 async function sendConfirmation(sub){setTestStatus('');try{const device=sub||await (await registration()).pushManager.getSubscription();if(!device)throw Error('Sem inscrição');const result=await api(userId,{action:'test',endpoint:device.endpoint});if(result.accepted)setTestStatus('Teste aceito pelo serviço de entrega. Confira no seu dispositivo. O agendamento é validado separadamente.');else setTestStatus(({rate_limit:'Aguarde 30 segundos antes de repetir o teste.',database_unavailable:'O serviço de notificações não conseguiu consultar o banco.',expired:'A inscrição deste aparelho expirou. Reative as notificações neste dispositivo.',push_rejected:'O serviço de entrega rejeitou a notificação.',transport_error:'O Worker não conseguiu se conectar ao serviço de entrega.',not_registered:'Este aparelho não está inscrito para receber notificações.',unavailable:'O serviço de notificações está temporariamente indisponível.'}[result.reason]||'A notificação de teste não foi aceita. Tente novamente pelo Perfil.'))}catch{setTestStatus('Não foi possível enviar a notificação de teste. Tente novamente pelo Perfil.')}}
 function retryTest(){return act(()=>sendConfirmation(null))}
 function savePreferences(training,weighing,ask=false){return act(async()=>{
  if(!verified||!navigator.onLine)throw Error('Conecte-se à internet para alterar as notificações.');
  let subscription=null;
  const enabling=ask||training&&!data?.preferences.training||weighing&&!data?.preferences.weighing;
  if(enabling&&(training||weighing)){
   if(!data?.available||!data.publicKey)throw Error('Serviço de notificações ainda indisponível.');
   if(ask||!local)subscription=await subscribe(data.publicKey,pwa);
  }
  const d=await api(userId,{action:'preferences',training,weighing,timezone:tz(),...(subscription?{subscription:subscription.toJSON()}:{})});
  setData(d);setSyncPending(d.synced===false&&(training||weighing));
  if(enabling&&(training||weighing)){await sendConfirmation(subscription)}else setTestStatus('');
  if(subscription)setLocal(true);
  if(!training&&!weighing){try{await (await (await navigator.serviceWorker.getRegistration('/'))?.pushManager?.getSubscription())?.unsubscribe()}catch{}setLocal(false)}
  if(subscription||local&&(training||weighing))remember(userId,'yes');else if(!training&&!weighing)remember(userId,'no');setShow(false);
 })}
 function chooseYes(){const p=data?.preferences;return savePreferences(p?.prompted?p.training:true,p?.prompted?p.weighing:true,true)}
 function chooseNo(){if(data?.preferences.prompted){remember(userId,'no');setShow(false);setError('');return}return savePreferences(false,false)}
 function attach(){return act(async()=>{
  if(!data?.available||!data.publicKey)throw Error('Serviço de notificações ainda indisponível.');
  const sub=await subscribe(data.publicKey,pwa);
  const d=await api(userId,{action:'attach',timezone:tz(),subscription:sub.toJSON()});setData(d);setLocal(true);setSyncPending(d.synced===false);remember(userId,'yes');await sendConfirmation(sub);setShow(false)
 })}
 const value={data,busy,error,local,syncPending,testStatus,retryTest,savePreferences,attach,reload,clearError:()=>setError('')};
 return <Context.Provider value={value}>{children}{testStatus&&!show&&<div className="notification-test-status" role="status"><span>{testStatus}</span><button className="iconbutton" aria-label="Fechar mensagem" onClick={()=>setTestStatus('')}><X size={18}/></button></div>}{verified&&data&&show&&<Consent busy={busy} error={error} onYes={chooseYes} onNo={chooseNo} available={data.available}/>}</Context.Provider>
}
function Consent({busy,error,onYes,onNo,available}){
 const ref=useRef(null),id=useId();useEffect(()=>{const d=ref.current;d.showModal();return()=>{if(d.open)d.close()}},[]);
 return <dialog className="navigation-sheet notification-consent" ref={ref} aria-labelledby={id} onCancel={e=>{e.preventDefault();if(!busy)onNo()}}>
  <div className="notification-consent-icon"><Bell size={30}/></div><h2 id={id}>Ativar notificações?</h2><p className="muted">Receba lembretes dos seus treinos e pesagens. Você pode mudar suas preferências quando quiser em Perfil → Notificações.</p>
  {error&&<p className="error" role="alert">{error}</p>}
  {!available&&<small>O serviço ainda está indisponível. Você poderá ativá-lo pelo Perfil.</small>}
  <button className="primary wide" disabled={busy||!available} onClick={onYes}>{busy?'Aguarde…':'Sim, ativar'}</button><button className="textbutton wide" disabled={busy} onClick={onNo}>Agora não</button>
 </dialog>
}
export function NotificationsScreen({onBack,onWeight}){
 const n=useNotifications(),p=n?.data?.preferences;
 return <main className="destination-main"><header className="destination-header"><button className="iconbutton" aria-label="Voltar ao perfil" onClick={onBack}><ArrowLeft size={23}/></button><h1>Notificações</h1></header>
 {!p?<div className="flat-empty"><p>{n?.error||'Carregando…'}</p><button className="textbutton" onClick={n?.reload}>Tentar novamente</button></div>:<>
 <section className="notification-settings" aria-label="Categorias de notificações">
  <label className="notification-row"><Dumbbell size={22}/><span>Treinos</span><input type="checkbox" role="switch" aria-label="Treinos" checked={p.training} disabled={n.busy} onChange={e=>n.savePreferences(e.target.checked,p.weighing)}/></label>
  <label className="notification-row"><Scale size={22}/><span>Pesagem</span><input type="checkbox" role="switch" aria-label="Pesagem" checked={p.weighing} disabled={n.busy} onChange={e=>n.savePreferences(p.training,e.target.checked)}/></label>
 </section>
 {p.weighing&&!n.data.weightScheduled&&<button className="textbutton wide" onClick={onWeight}>Configurar horário de pesagem</button>}
 {(p.training||p.weighing)&&!n.local&&<div className="notification-device"><p className="muted">Permita as notificações neste dispositivo para receber os lembretes.</p><button className="primary wide" disabled={n.busy||!n.data.available} onClick={n.attach}>Ativar neste dispositivo</button></div>}
 {n.data.available&&n.local&&(p.training||p.weighing)&&<button className="textbutton wide" disabled={n.busy} onClick={n.retryTest}>Enviar notificação de teste</button>}
 {!n.data.available&&<p className="muted">O serviço de notificações está indisponível.</p>}
 {n.syncPending&&<p className="muted">Preferências salvas. A sincronização do agendamento está pendente. <button className="textbutton" disabled={n.busy} onClick={n.reload}>Tentar novamente</button></p>}
 {n.error&&<p role="alert" className="error">{n.error}</p>}
 </>}</main>
}
