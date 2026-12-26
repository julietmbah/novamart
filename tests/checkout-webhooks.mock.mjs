import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const src=readFileSync(new URL('../src/lib/checkout/payments/webhook.ts',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {validWebhookSignature,webhookEvent,readWebhookBody,MAX_WEBHOOK_BYTES}=await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const reference='NMTEST-'+'a'.repeat(32),secret='sk_test_fake',signing='whsec_fake',now=1760000000;
const raw=Buffer.from(JSON.stringify({event:'charge.success',data:{reference,domain:'test',status:'success'}}));
const sign=(data=raw)=>createHmac('sha512',secret).update(data).digest('hex');
const modern=(t=now)=>`t=${t},v1=whk_test:${createHmac('sha512',signing).update(`${t}.`).update(raw).digest('hex')}`;
const tests=[
 ['valid legacy raw signature',()=>assert.equal(validWebhookSignature(raw,sign(),null,secret),true)],
 ['tampering rejected',()=>assert.equal(validWebhookSignature(Buffer.concat([raw,Buffer.from(' ')]),sign(),null,secret),false)],
 ['missing or malformed signature rejected',()=>{for(const s of [null,'abc','g'.repeat(128)])assert.equal(validWebhookSignature(raw,s,null,secret),false);}],
 ['live legacy key rejected',()=>assert.equal(validWebhookSignature(raw,sign(),null,'sk_live_fake'),false)],
 ['valid timestamped signature',()=>assert.equal(validWebhookSignature(raw,null,modern(),secret,signing,now),true)],
 ['timestamp outside five minutes rejected',()=>assert.equal(validWebhookSignature(raw,null,modern(now-301),secret,signing,now),false)],
 ['future timestamp rejected',()=>assert.equal(validWebhookSignature(raw,null,modern(now+301),secret,signing,now),false)],
 ['invalid modern signature cannot downgrade',()=>assert.equal(validWebhookSignature(raw,sign(),'invalid',secret,signing,now),false)],
 ['configured new signing secret requires new signature',()=>assert.equal(validWebhookSignature(raw,sign(),null,secret,signing,now),false)],
 ['dual headers require explicit legacy opt-in without signing secret',()=>assert.equal(validWebhookSignature(raw,sign(),modern(),secret,undefined,now),false)],
 ['dual headers accepted with verified test legacy signature and opt-in',()=>assert.equal(validWebhookSignature(raw,sign(),modern(),secret,undefined,now,true),true)],
 ['dual headers reject wrong legacy signature',()=>assert.equal(validWebhookSignature(raw,'0'.repeat(128),modern(),secret,undefined,now,true),false)],
 ['dual headers reject missing legacy signature',()=>assert.equal(validWebhookSignature(raw,null,modern(),secret,undefined,now,true),false)],
 ['dual headers reject tampered body',()=>assert.equal(validWebhookSignature(Buffer.concat([raw,Buffer.from(' ')]),sign(),modern(),secret,undefined,now,true),false)],
 ['dual headers reject live API key',()=>assert.equal(validWebhookSignature(raw,sign(),modern(),'sk_live_fake',undefined,now,true),false)],
 ['legacy opt-in cannot bypass configured modern signature',()=>assert.equal(validWebhookSignature(raw,sign(),'invalid',secret,signing,now,true),false)],
 ['legacy opt-in cannot bypass invalid configured secret',()=>assert.equal(validWebhookSignature(raw,sign(),modern(),secret,'https://invalid',now,true),false)],
 ['multiple signatures supported',()=>assert.equal(validWebhookSignature(raw,null,modern()+',v1=whk_other:'+('0'.repeat(128)),secret,signing,now),true)],
 ['only matching successful test references processed',()=>{const e=webhookEvent(raw);assert.equal(e.kind,'charge');assert.equal(e.reference,reference);assert.match(e.hash,/^[a-f0-9]{64}$/);}],
 ['unrelated and live events ignored',()=>{for(const e of [{event:'refund.processed'},{event:'charge.success',data:{reference,domain:'live',status:'success'}},{event:'charge.success',data:{reference:'unrelated',status:'success'}}])assert.equal(webhookEvent(Buffer.from(JSON.stringify(e))).kind,'ignore');}],
 ['malformed body rejected',()=>assert.equal(webhookEvent(Buffer.from('{')).kind,'invalid')],
 ['body size limited without content length',async()=>assert.equal(await readWebhookBody(new Request('http://localhost',{method:'POST',body:Buffer.alloc(MAX_WEBHOOK_BYTES+1)})),null)],
 ['body bytes preserved',async()=>assert.deepEqual(Buffer.from(await readWebhookBody(new Request('http://localhost',{method:'POST',body:raw}))),raw)],
];
for(const [name,test] of tests){await test();console.log('PASS '+name);}
