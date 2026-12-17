import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
export const MAX_WEBHOOK_BYTES=128*1024;
function equalHex(expected:Buffer,actual:string){return /^[0-9a-f]{128}$/i.test(actual)&&timingSafeEqual(expected,Buffer.from(actual,'hex'));}
// Server configuration selects signature mode. Never downgrade when a signing secret is configured.
export function validWebhookSignature(body:Uint8Array,legacy:string|null,modern:string|null,apiSecret:string,signingSecret?:string,now=Math.floor(Date.now()/1000),allowLegacyWithModern=false){
  if(signingSecret){
    if(modern===null)return false;
    if(!signingSecret?.startsWith('whsec_')||modern.length>4096)return false;
    const fields=modern.split(',').map(x=>x.trim());const times=fields.filter(x=>x.startsWith('t='));
    if(times.length!==1)return false;
    const timestamp=times[0].slice(2);
    if(!/^\d{1,12}$/.test(timestamp)||Math.abs(now-Number(timestamp))>300)return false;
    const expected=createHmac('sha512',signingSecret).update(timestamp+'.').update(body).digest();
    return fields.some(x=>{const match=/^v1=whk_[A-Za-z0-9_-]+:([a-fA-F0-9]{128})$/.exec(x);return !!match&&equalHex(expected,match[1]);});
  }
  // Legacy test integrations only; dual-header support requires explicit server opt-in.
  if((modern!==null&&!allowLegacyWithModern)||!legacy||!apiSecret.startsWith('sk_test_'))return false;
  return equalHex(createHmac('sha512',apiSecret).update(body).digest(),legacy);
}
export function webhookEvent(body:Uint8Array):{kind:'ignore'}|{kind:'charge';reference:string;hash:string}|{kind:'invalid'}{
  let value:unknown;try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(body));}catch{return {kind:'invalid'};}
  if(!value||typeof value!=='object')return {kind:'invalid'};
  const v=value as {event?:unknown;data?:{reference?:unknown;domain?:unknown;status?:unknown}};
  if(typeof v.event!=='string')return {kind:'invalid'};
  if(v.event!=='charge.success')return {kind:'ignore'};
  if(typeof v.data?.reference!=='string'||!/^NMTEST-[a-f0-9]{32}$/.test(v.data.reference)||v.data.domain==='live')return {kind:'ignore'};
  if(v.data.status!=='success')return {kind:'invalid'};
  return {kind:'charge',reference:v.data.reference,hash:createHash('sha256').update(body).digest('hex')};
}
export async function readWebhookBody(request:Request):Promise<Uint8Array|null>{
  if(Number(request.headers.get('content-length'))>MAX_WEBHOOK_BYTES||!request.body)return null;
  const reader=request.body.getReader();const chunks:Uint8Array[]=[];let total=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_WEBHOOK_BYTES){await reader.cancel();return null;}chunks.push(value);}}finally{reader.releaseLock();}
  return Buffer.concat(chunks,total);
}
