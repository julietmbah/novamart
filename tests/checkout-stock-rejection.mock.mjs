import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
async function load(path){const source=readFileSync(new URL(path,import.meta.url),'utf8');const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);}
const {paymentRequest,PaymentRequestError}=await load('../src/lib/checkout/payments/payment.ts');
const {orderAttemptKey,resetMatchingOrderAttempt}=await load('../src/lib/checkout/orders/order.ts');
const code='STOCK_UNAVAILABLE';
async function check(path,status,body,expected){const old=globalThis.fetch;try{globalThis.fetch=async()=>Response.json(body,{status});await assert.rejects(paymentRequest(path,{}),e=>e instanceof PaymentRequestError&&e.code===expected);}finally{globalThis.fetch=old;}}
const cases=[
 ['definitive stock rejection recognized on payment start',()=>check('start',409,{code,message:'Update your cart'},code)],
 ['changed cart, price or physical stock receives safe cart recovery',()=>check('start',409,{code:'CART_CHANGED',message:'Update your cart'},'CART_CHANGED')],
 ['generic conflict does not abandon an uncertain payment',()=>check('start',409,{message:'Unknown payment outcome'},'UNKNOWN')],
 ['same text without structured code is not a stock rejection',()=>check('start',409,{message:'Some items are no longer available in the quantity you selected.'},'UNKNOWN')],
 ['provider or server error cannot trigger stock recovery',()=>check('start',503,{code,message:'Error'},'UNKNOWN')],
 ['verification errors cannot trigger stock recovery',()=>check('verify',409,{code,message:'Error'},'UNKNOWN')],
 ['network errors remain uncertain',async()=>{const old=globalThis.fetch;try{globalThis.fetch=async()=>{throw new TypeError('Failed to fetch');};await assert.rejects(paymentRequest('start',{}),e=>!(e instanceof PaymentRequestError));}finally{globalThis.fetch=old;}}],
 ['recovery clears only the rejected attempt and permits a fresh checkout',()=>{const data=new Map();const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};const a='fa582001-0000-4000-8000-000000000001',b='fa582001-0000-4000-8000-000000000002';orderAttemptKey('guest',storage,()=>a);orderAttemptKey('other',storage,()=>a);resetMatchingOrderAttempt('guest',a,storage);assert.equal(orderAttemptKey('guest',storage,()=>b),b);resetMatchingOrderAttempt('guest',a,storage);assert.equal(orderAttemptKey('guest',storage,()=>a),b);assert.equal(orderAttemptKey('other',storage,()=>b),a);}]
];
for(const [name,test] of cases){await test();console.log('PASS '+name);}
