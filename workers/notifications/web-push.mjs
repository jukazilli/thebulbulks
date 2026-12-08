// RFC 8291 encrypted Web Push, RFC 8292 VAPID.
const enc=new TextEncoder();
const bytes=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const concat=(...a)=>{const b=new Uint8Array(a.reduce((n,x)=>n+x.length,0));let p=0;for(const x of a){b.set(x,p);p+=x.length}return b};
const hosts=new Set(['fcm.googleapis.com','updates.push.services.mozilla.com','push.services.mozilla.com','web.push.apple.com']);
export function validateSubscription(s){
 if(!s||typeof s.endpoint!=='string'||s.endpoint.length>2048||!s.keys||typeof s.keys.p256dh!=='string'||typeof s.keys.auth!=='string')throw Error('Invalid subscription');
 const u=new URL(s.endpoint);
 // No arbitrary fetches, ports, redirects, credentials or URL fragments.
 if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||!hosts.has(u.hostname)&&!u.hostname.endsWith('.push.apple.com'))throw Error('Unsupported push service');
 if(!/^[\w-]+$/.test(s.keys.p256dh)||!(/^[\w-]+$/).test(s.keys.auth)||bytes(s.keys.p256dh).length!==65||bytes(s.keys.p256dh)[0]!==4||bytes(s.keys.auth).length!==16)throw Error('Invalid push keys');
 return {endpoint:u.href,keys:{p256dh:s.keys.p256dh,auth:s.keys.auth}};
}
async function hkdf(ikm,salt,info,len){const k=await crypto.subtle.importKey('raw',ikm,'HKDF',false,['deriveBits']);return new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},k,len*8))}
export async function encryptPush(subscription,payload){
 const s=validateSubscription(subscription),client=bytes(s.keys.p256dh),auth=bytes(s.keys.auth);
 const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
 const server=new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey));
 const peer=await crypto.subtle.importKey('raw',client,{name:'ECDH',namedCurve:'P-256'},false,[]);
 const shared=new Uint8Array(await crypto.subtle.deriveBits({name:'ECDH',public:peer},pair.privateKey,256));
 const ikm=await hkdf(shared,auth,concat(enc.encode('WebPush: info\0'),client,server),32);
 const salt=crypto.getRandomValues(new Uint8Array(16));
 const cek=await hkdf(ikm,salt,enc.encode('Content-Encoding: aes128gcm\0'),16);
 const nonce=await hkdf(ikm,salt,enc.encode('Content-Encoding: nonce\0'),12);
 const plain=concat(enc.encode(JSON.stringify(payload)),new Uint8Array([2]));
 if(plain.length>3993)throw Error('Push payload too large');
 const key=await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['encrypt']);
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce,tagLength:128},key,plain));
 return concat(salt,new Uint8Array([0,0,16,0,65]),server,cipher);
}
export function vapidPublicKey(jwk){return b64(concat(new Uint8Array([4]),bytes(jwk.x),bytes(jwk.y)))}
async function authorization(endpoint,jwk,subject){
 const k=await crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const header=b64(enc.encode(JSON.stringify({typ:'JWT',alg:'ES256'}))),claims=b64(enc.encode(JSON.stringify({aud:new URL(endpoint).origin,exp:Math.floor(Date.now()/1000)+3600,sub:subject})));
 const input=header+'.'+claims,signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},k,enc.encode(input));
 return 'vapid t='+input+'.'+b64(signature)+', k='+vapidPublicKey(jwk);
}
export async function sendPush(subscription,payload,env){
 let s,body,auth;try{ s=validateSubscription(subscription);const jwk=JSON.parse(env.VAPID_PRIVATE_JWK);[body,auth]=await Promise.all([encryptPush(s,payload),authorization(s.endpoint,jwk,env.VAPID_SUBJECT)]);}catch(e){throw Object.assign(new Error('Push preparation failed',{cause:e}),{stage:'crypto'})}
 let r;try{r=await fetch(s.endpoint,{method:'POST',headers:{Authorization:auth,'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',TTL:'900',Urgency:'normal',Topic:payload.kind==='activation'?'activation-confirmation':payload.kind==='training'?'training-reminder':'weight-reminder'},body,redirect:'manual',signal:AbortSignal.timeout(12000)});}catch(e){throw Object.assign(new Error('Push request failed',{cause:e}),{stage:'fetch'})}
 // Never follow a redirect carrying a device payload or VAPID authorization.
 const status=r.status;try{await r.body?.cancel()}catch{}return status;
}
