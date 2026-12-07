export function mergedItems(remote,outbox){const m=new Map(remote.map(i=>[i.id,i]));for(const o of outbox){if(!m.has(o.item.id))m.set(o.item.id,{...o.item,syncState:o.state==='blocked'?'blocked':'pending'});else if(o.state==='blocked')m.set(o.item.id,{...o.item,syncState:'blocked'})}return [...m.values()]}
export function retryDelay(attempts){return Math.min(60000,2000*2**Math.min(5,Math.max(0,attempts-1)))}
export function failureKind(status){if(status===401||status===403)return 'auth';if(status===408||status===429||status>=500||status===0)return 'retry';return 'blocked'}
