import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import ts from 'typescript';
const source=readFileSync(new URL('../src/lib/checkout/orders/order.ts',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {orderLines,isOrderReceipt,OrderError,submitOrder,orderAttemptKey,resetOrderAttempt}=await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const cache=new Map();const storage={getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
const key=randomUUID();const lines=[{productId:'b',variantId:null,quantity:2,price:100,name:'Item'},{productId:'a',variantId:'v',quantity:1,price:200}];
const details={email:'test@example.com',name:'Test',phone:'08012345678',address1:'Test Street',address2:'',city:'Ikeja',state:'Lagos',postal:''};
const shipping={id:'test',fee_kobo:100};const receipt={orderNumber:'NM-'+'A'.repeat(32),totalKobo:500,status:'pending_payment',paymentStatus:'unpaid'};
const originalFetch=globalThis.fetch;
const cases=[
 ['cart request sends only item identifiers, quantities and expected price',()=>assert.deepEqual(orderLines(lines),[{productId:'a',variantId:'v',quantity:1,expectedPrice:200},{productId:'b',variantId:null,quantity:2,expectedPrice:100}])],
 ['request line order is stable',()=>assert.deepEqual(orderLines(lines),orderLines([...lines].reverse()))],
 ['same tab attempt reuses key',()=>{assert.equal(orderAttemptKey('guest',storage,()=>key),key);assert.equal(orderAttemptKey('guest',storage,randomUUID),key);}],
 ['different account uses a different key',()=>assert.notEqual(orderAttemptKey('a',storage,randomUUID),orderAttemptKey('b',storage,randomUUID))],
 ['only opaque retry keys stored',()=>assert.ok([...cache.values()].every(v=>/^[0-9a-f-]{36}$/.test(v)))],
 ['explicit new order resets key',()=>{resetOrderAttempt('guest',storage);assert.notEqual(orderAttemptKey('guest',storage,randomUUID),key);}],
 ['unpaid order receipt accepted',()=>assert.ok(isOrderReceipt(receipt))],
 ['invalid or paid response rejected',()=>{for(const x of [null,{}, {...receipt,paymentStatus:'paid'},{...receipt,totalKobo:-1},{...receipt,totalKobo:1.5},{...receipt,orderNumber:'fake'}])assert.equal(isOrderReceipt(x),false);}],
 ['submit posts expected order details, not a client total',async()=>{globalThis.fetch=async(url,opt)=>{assert.equal(url,'/api/checkout/orders');assert.equal(opt.method,'POST');assert.equal(opt.cache,'no-store');assert.deepEqual(JSON.parse(opt.body),{userId:null,key,details,shipping,lines:orderLines(lines)});return Response.json(receipt);};assert.deepEqual(await submitOrder(null,key,details,shipping,lines),receipt);}],
 ['price change response blocks creation',async()=>{globalThis.fetch=async()=>Response.json({message:'Your cart has changed.',code:'CART_CHANGED'},{status:409});await assert.rejects(submitOrder(null,key,details,shipping,lines),e=>e instanceof OrderError&&e.code==='CART_CHANGED');}],
 ['used key response does not silently create another order',async()=>{globalThis.fetch=async()=>Response.json({message:'Start a new order only if needed.',code:'KEY_USED'},{status:409});await assert.rejects(submitOrder(null,key,details,shipping,lines),e=>e.code==='KEY_USED');}],
 ['lost response fails and retry can reuse the same key',async()=>{let calls=0;globalThis.fetch=async(_url,opt)=>{assert.equal(JSON.parse(opt.body).key,key);if(++calls===1)throw Error('offline');return Response.json(receipt);};await assert.rejects(submitOrder(null,key,details,shipping,lines));assert.deepEqual(await submitOrder(null,key,details,shipping,lines),receipt);}],
 ['malformed success is not shown as order created',async()=>{globalThis.fetch=async()=>Response.json({ok:true});await assert.rejects(submitOrder(null,key,details,shipping,lines),e=>e.code==='UNKNOWN');}],
];
try{for(const [name,fn] of cases){await fn();console.log('PASS '+name);}}finally{globalThis.fetch=originalFetch;}
