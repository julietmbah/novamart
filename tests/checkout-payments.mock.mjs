import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const src=readFileSync(new URL('../src/lib/checkout/payments/payment.ts',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {hostedUrl,initializedPayment,checkedPayment,paymentRequest}=await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const ref='NMTEST-'+'a'.repeat(32),url='https://checkout.paystack.com/abc',amount=150000;
const init={status:true,data:{reference:ref,authorization_url:url}};
const verified={status:true,data:{reference:ref,amount,currency:'NGN',domain:'test',status:'success',id:123456}};
const cases=[
 ['official hosted URL accepted',()=>assert.equal(hostedUrl(url),true)],
 ['unsafe redirects rejected',()=>{for(const s of ['http://checkout.paystack.com/a','https://checkout.paystack.com.bad.test/a','https://evil.test/a','https://user@checkout.paystack.com/a'])assert.equal(hostedUrl(s),false);}],
 ['initialization requires matching reference',()=>{assert.equal(initializedPayment(init,ref),url);assert.equal(initializedPayment(init,'different'),null);}],
 ['verified test success accepted',()=>assert.deepEqual(checkedPayment(verified,ref,amount),{state:'success',transaction:'123456'})],
 ['wrong amount rejected',()=>assert.equal(checkedPayment(verified,ref,amount+1).state,'unknown')],
 ['wrong reference rejected',()=>assert.equal(checkedPayment(verified,'wrong',amount).state,'unknown')],
 ['live mode rejected',()=>assert.equal(checkedPayment({...verified,data:{...verified.data,domain:'live'}},ref,amount).state,'unknown')],
 ['wrong currency rejected',()=>assert.equal(checkedPayment({...verified,data:{...verified.data,currency:'USD'}},ref,amount).state,'unknown')],
 ['failed payment not accepted as success',()=>assert.equal(checkedPayment({...verified,data:{...verified.data,status:'failed'}},ref,amount).state,'failed')],
 ['pending payment not accepted as success',()=>assert.equal(checkedPayment({...verified,data:{...verified.data,status:'pending'}},ref,amount).state,'pending')],
 ['unsafe transaction ID rejected',()=>assert.equal(checkedPayment({...verified,data:{...verified.data,id:Number.MAX_SAFE_INTEGER+1}},ref,amount).state,'unknown')],
 ['API request contains no client payment amount',async()=>{const old=globalThis.fetch;try{globalThis.fetch=async(path,opt)=>{assert.equal(path,'/api/checkout/payment/start');assert.deepEqual(JSON.parse(opt.body),{key:'key',orderNumber:'order',userId:null});return Response.json({reference:ref,url});};assert.deepEqual(await paymentRequest('start',{key:'key',orderNumber:'order',userId:null}),{reference:ref,url});}finally{globalThis.fetch=old;}}],
];
for(const [name,test] of cases){await test();console.log('PASS '+name);}
