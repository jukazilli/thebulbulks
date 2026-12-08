import 'server-only';
export const workerConfigured=()=>Boolean(process.env.NOTIFICATIONS_WORKER_URL&&process.env.NOTIFICATIONS_INTERNAL_TOKEN&&process.env.NOTIFICATIONS_VAPID_PUBLIC_KEY);
export async function syncNotifications(userId){
 if(!workerConfigured())return false;
 try{
  const response=await fetch(new URL('/v2/sync',process.env.NOTIFICATIONS_WORKER_URL),{method:'POST',headers:{Authorization:'Bearer '+process.env.NOTIFICATIONS_INTERNAL_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({userId}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
  return response.ok&&(await response.json()).databaseReady===true;
 }catch{return false}
}

export async function notificationServiceReady(){if(!workerConfigured())return false;try{const r=await fetch(new URL('/health',process.env.NOTIFICATIONS_WORKER_URL),{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4000)});return r.ok&&(await r.json()).pushEnabled===true}catch{return false}}
export async function testNotification(userId,subscription){if(!workerConfigured())return {accepted:false,reason:'unavailable'};try{const r=await fetch(new URL('/v2/test',process.env.NOTIFICATIONS_WORKER_URL),{method:'POST',headers:{Authorization:'Bearer '+process.env.NOTIFICATIONS_INTERNAL_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({userId,subscription}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});if(!r.ok)return {accepted:false,reason:'unavailable'};const j=await r.json();return {accepted:j.accepted===true,reason:typeof j.reason==='string'?j.reason:null}}catch{return {accepted:false,reason:'unavailable'}}}
