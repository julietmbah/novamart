import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readBoundedText,RequestBodyLimitError} from '../src/lib/security/request-body.ts';
import {sessionCookieOptions} from '../src/lib/supabase/session-context.ts';
const encode=new TextEncoder();
function request(chunks,headers={}){
  let cancelled=false,reads=0;
  const body=new ReadableStream({pull(controller){
    reads++;
    if(chunks.length)controller.enqueue(chunks.shift());else controller.close();
  },cancel(){cancelled=true;}},{highWaterMark:0});
  return {request:new Request('http://localhost:3001/api/checkout/orders',{method:'POST',body,duplex:'half',headers}),get cancelled(){return cancelled},get reads(){return reads}};
}
assert.equal(await readBoundedText(request([encode.encode('{"a":1}')]).request,7),'{"a":1}');
const utf=encode.encode('₦');assert.equal(await readBoundedText(request([utf.slice(0,1),utf.slice(1)]).request,3),'₦');
const multi=request([utf,utf,utf,utf]);await assert.rejects(readBoundedText(multi.request,7),RequestBodyLimitError);assert.equal(multi.cancelled,true);assert.equal(multi.reads,3);
const huge=request([encode.encode('a')],{'content-length':'99999999'});await assert.rejects(readBoundedText(huge.request,10),RequestBodyLimitError);assert.equal(huge.reads,0);
const invalid=request([new Uint8Array([0xff])]);await assert.rejects(readBoundedText(invalid.request,10));assert.equal(invalid.cancelled,true);
await assert.rejects(readBoundedText(new Request('http://localhost:3001'),10));
await assert.rejects(readBoundedText(request([encode.encode('a')],{'content-length':'bad'}).request,10),RequestBodyLimitError);
for(const env of ['development','production']){
 const original=process.env.NODE_ENV;process.env.NODE_ENV=env;
 try{for(const context of ['customer','admin','recovery']){const options=sessionCookieOptions(context);assert.equal(options.httpOnly,true);assert.equal(options.sameSite,'lax');assert.equal(options.secure,env==='production');assert.equal(options.path,'/');}}
 finally{if(original===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=original;}
}
assert.equal(sessionCookieOptions('customer').name,undefined);
for(const path of ['account/orders','account/payments','shopping','cart/quote','checkout/orders','checkout/customer','checkout/receipt','checkout/payment/start','checkout/payment/verify','catalogue/availability']){
 const code=readFileSync(new URL('../src/app/api/'+path+'/route.ts',import.meta.url),'utf8');
 assert.match(code,/readBoundedText\(request,\d+\)/);assert.doesNotMatch(code,/request\.(text|json)\(\)/);
 assert.match(code,/413/);
}
console.log('PASS bounded byte reads, chunked overflow, early cancellation, malformed data, protected cookies and all updated API handlers.');
