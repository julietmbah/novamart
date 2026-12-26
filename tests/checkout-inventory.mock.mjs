// Phase 5.8 client integration mocks. SQL concurrency and provider delivery require real integration tests.
// Run after npm ci: node tests/checkout-inventory.mock.mjs
import assert from 'node:assert/strict';
import ts from 'typescript';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
const item={productId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',variantId:null,quantity:2};
const A='aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb';
const clone=x=>JSON.parse(JSON.stringify(x));
const key=x=>`${x.productId}:${x.variantId??'base'}`;
const cache=new Map([['novamart-cart-v1',JSON.stringify([item])]]),accounts=new Map(),receipts=new Set();
const account=id=>{if(!accounts.has(id))accounts.set(id,{items:[],wishlist:[],revision:0});return accounts.get(id);};
let identity=null;
const storage={getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
const w=new EventTarget();w.location={pathname:'/products'};w.setInterval=()=>0;w.clearInterval=()=>{};
const doc=new EventTarget();doc.visibilityState='visible';
const schema={safeParse:x=>({success:Array.isArray(x),data:x}),parse:x=>x};
const req=async(url,opts)=>{
 if(url.endsWith('/quote'))return {ok:true,json:async()=>({lines:JSON.parse(opts.body).map(x=>({...x,available:x.quantity<=5,message:'Not enough stock'}))})};
 const s=identity?account(identity):{items:[],wishlist:[],revision:0};
 if(opts.method==='POST'){
  const {userId,action:a}=JSON.parse(opts.body);if(userId!==identity)return{ok:false,json:async()=>({message:'Session changed'})};
  if(a.kind==='merge'){if(!receipts.has(a.mergeId)){receipts.add(a.mergeId);for(const x of a.items){const found=s.items.find(y=>key(y)===key(x));if(found)found.quantity+=x.quantity;else s.items.push(clone(x));}s.revision++;}}
  if(a.kind==='wishlist'){s.wishlist=a.saved?[...new Set([...s.wishlist,a.productId])]:s.wishlist.filter(x=>x!==a.productId);s.revision++;}
  if(a.kind==='add'){const x=s.items.find(y=>key(y)===key(a.item));if(x)x.quantity+=a.item.quantity;else s.items.push(clone(a.item));s.revision++;}
  if(a.kind==='quantity'){const x=s.items.find(y=>key(y)===key(a.item));if(x)x.quantity=a.quantity;s.revision++;}
  if(a.kind==='remove'){s.items=s.items.filter(y=>key(y)!==key(a.item));s.revision++;}
 }
 const result=clone({userId:identity,state:s});return{ok:true,json:async()=>result};
};
const exportsObj={};const source=ts.transpileModule(fs.readFileSync('src/lib/cart/store.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports:exportsObj,require:id=>id==='react'?{useSyncExternalStore:(_s,get)=>get()}:id==='./types'?{cartKey:key,cartSchema:schema,MAX_CART_LINES:50,MAX_CART_QUANTITY:99}:id==='@/lib/shopping/types'?{shoppingResponseSchema:schema}:{notify:()=>{}},window:w,document:doc,localStorage:storage,navigator:{locks:{request:(_n,fn)=>fn()}},crypto,fetch:req,AbortSignal,Event,JSON,Error,Promise,Set,console});
const store=exportsObj;const wait=async()=>{for(let i=0;i<15;i++)await new Promise(r=>setImmediate(r));};

const load=async path=>{const {outputText}=ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);};
const {finalizedTestOrder,guestPaymentCartKey}=await load('src/lib/checkout/payments/payment.ts');
const {orderAttemptKey,resetMatchingOrderAttempt}=await load('src/lib/checkout/orders/order.ts');
const stop=store.startShoppingSync();await wait();
try{
  assert.equal(finalizedTestOrder({state:'success',orderFinalized:true}),true);console.log('PASS confirmed order permits cart cleanup');
  for(const v of [null,{}, {state:'success',orderFinalized:false},{state:'success',orderFinalized:'true'},{state:'failed',orderFinalized:true}])assert.equal(finalizedTestOrder(v),false);console.log('PASS review or failure does not permit cart cleanup');
  assert.notEqual(guestPaymentCartKey('a'),guestPaymentCartKey('b'));console.log('PASS payment-specific guest cart token');
  const k=orderAttemptKey('guest',storage,crypto.randomUUID);resetMatchingOrderAttempt('guest','older',storage);assert.equal(orderAttemptKey('guest',storage,crypto.randomUUID),k);resetMatchingOrderAttempt('guest',k,storage);assert.notEqual(orderAttemptKey('guest',storage,crypto.randomUUID),k);console.log('PASS old callback cannot remove a new checkout key');
  assert.equal(await store.captureGuestCheckoutCart([{...item,quantity:1}]),null);const id=await store.captureGuestCheckoutCart([item]);assert.ok(id);console.log('PASS only an exact guest cart is captured');
  await store.addCartItem({...item,quantity:1});await store.clearPaidGuestCart(id);assert.equal(store.readCart()[0].quantity,3);console.log('PASS changed guest cart retained');
  const fresh=await store.captureGuestCheckoutCart([{...item,quantity:3}]);await store.clearPaidGuestCart(fresh);assert.equal(store.readCart().length,0);console.log('PASS unchanged guest cart cleared');
  await store.addCartItem(item);await store.clearPaidGuestCart(fresh);assert.equal(store.readCart()[0].quantity,2);console.log('PASS replay cannot clear newly added guest items');
  const other=await store.captureGuestCheckoutCart([item]);identity=A;await store.clearPaidGuestCart(other);assert.equal(JSON.parse(cache.get('novamart-guest-cart-v2')).items[0].quantity,2);console.log('PASS switched account cannot clear guest cart');
}finally{stop();}
