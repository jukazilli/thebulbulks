import 'server-only';
export const workerConfigured=()=>Boolean(process.env.NOTIFICATIONS_WORKER_URL&&process.env.NOTIFICATIONS_INTERNAL_TOKEN&&process.env.NOTIFICATIONS_VAPID_PUBLIC_KEY);
export async function syncNotifications(userId){
 if(!workerConfigured())return false;
 try{
  const response=await fetch(new URL('/v2/sync',process.env.NOTIFICATIONS_WORKER_URL),{method:'POST',headers:{Authorization:'Bearer '+process.env.NOTIFICATIONS_INTERNAL_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({userId}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
  return response.ok;
 }catch{return false}
}
