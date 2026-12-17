// Client-store contract test, not a PostgreSQL or browser integration test.
// Run after npm ci: node tests/shopping-store.mock.mjs
import assert from 'node:assert/strict';
import {stripTypeScriptTypes} from 'node:module';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
const item={productId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',variantId:null,quantity:2};
const A='aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb', B='bbbbbbbb-bbbb-4bbb-8bbb-aaaaaaaaaaaa';
const clone=x=>JSON.parse(JSON.stringify(x));
const key=x=>`${x.productId}:${x.variantId??'base'}`;
const cache=new Map([['novamart-cart-v1',JSON.stringify([item])]]),accounts=new Map(),receipts=new Set();
const account=id=>{if(!accounts.has(id))accounts.set(id,{items:[],wishlist:[],revision:0});return accounts.get(id);};
let identity=null,failed=false,failMerge=false,mergeCalls=0,price=150;
const storage={getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
const w=new EventTarget();w.location={pathname:'/products'};w.setInterval=()=>0;w.clearInterval=()=>{};
const doc=new EventTarget();doc.visibilityState='visible';
const schema={safeParse:x=>({success:Array.isArray(x),data:x}),parse:x=>x};
const req=async(url,opts)=>{
 if(failed)throw Error('offline');
 if(url.endsWith('/quote'))return {ok:true,json:async()=>({lines:JSON.parse(opts.body).map(x=>({...x,available:x.quantity<=5,price,message:'Not enough stock'}))})};
 const s=identity?account(identity):{items:[],wishlist:[],revision:0};
 if(opts.method==='POST'){
  const {userId,action:a}=JSON.parse(opts.body);if(userId!==identity)return{ok:false,json:async()=>({message:'Session changed'})};
  if(a.kind==='merge'){mergeCalls++;if(!receipts.has(a.mergeId)){receipts.add(a.mergeId);for(const x of a.items){const found=s.items.find(y=>key(y)===key(x));if(found)found.quantity+=x.quantity;else s.items.push(clone(x));}s.revision++;}if(failMerge){failMerge=false;throw Error('lost response');}}
  if(a.kind==='wishlist'){s.wishlist=a.saved?[...new Set([...s.wishlist,a.productId])]:s.wishlist.filter(x=>x!==a.productId);s.revision++;}
  if(a.kind==='add'){const x=s.items.find(y=>key(y)===key(a.item));if(x)x.quantity+=a.item.quantity;else s.items.push(clone(a.item));s.revision++;}
  if(a.kind==='quantity'){const x=s.items.find(y=>key(y)===key(a.item));if(x)x.quantity=a.quantity;s.revision++;}
  if(a.kind==='remove'){s.items=s.items.filter(y=>key(y)!==key(a.item));s.revision++;}
 }
 const result=clone({userId:identity,state:s});return{ok:true,json:async()=>result};
};
const exportsObj={};const source=stripTypeScriptTypes(fs.readFileSync('src/lib/cart/store.ts','utf8'),{mode:'transform'}).replace(/^import .*;\s*$/gm,'').replace(/export (?:async )?function (\w+)/g,match=>match.replace('export ','')).concat('\nObject.assign(exports,{useShoppingSnapshot,readCart,startShoppingSync,refreshShopping,invalidateShopping,addCartItem,addOrderItemForAccount,changeWishlist,changeCartQuantity,removeCartItem});');
vm.runInNewContext(source,{exports:exportsObj,useSyncExternalStore:(_s,get)=>get(),cartKey:key,cartSchema:schema,MAX_CART_LINES:50,MAX_CART_QUANTITY:99,shoppingResponseSchema:schema,notify:()=>{},require:id=>id==='react'?{useSyncExternalStore:(_s,get)=>get()}:id==='./types'?{cartKey:key,cartSchema:schema,MAX_CART_LINES:50,MAX_CART_QUANTITY:99}:id==='@/lib/shopping/types'?{shoppingResponseSchema:schema}:{notify:()=>{}},window:w,document:doc,localStorage:storage,navigator:{locks:{request:(_n,fn)=>fn()}},crypto,fetch:req,AbortSignal,Event,JSON,Error,Promise,Set,console});
const store=exportsObj;const snap=()=>store.useShoppingSnapshot();const wait=async()=>{for(let i=0;i<15;i++)await new Promise(r=>setImmediate(r));};
(async()=>{const stop=store.startShoppingSync();await wait();assert.equal(snap().status,'guest');assert.equal(store.readCart()[0].quantity,2);console.log('PASS legacy guest migration');
 await store.addCartItem({...item,quantity:1});assert.equal(store.readCart()[0].quantity,3);await assert.rejects(store.addCartItem({...item,quantity:3}),/stock/);console.log('PASS guest add and stock rejection');
 identity=A;failMerge=true;store.invalidateShopping();await wait();assert.equal(snap().status,'unavailable');assert.ok(cache.get('novamart-guest-cart-v2'));store.refreshShopping();await wait();assert.equal(snap().status,'customer');assert.equal(store.readCart()[0].quantity,3);assert.equal(mergeCalls,2);assert.equal(cache.has('novamart-guest-cart-v2'),false);console.log('PASS merge retry retains token and avoids duplicate in mock');
 await store.changeWishlist(item.productId,true);assert.equal(snap().wishlist.length,1);await store.changeCartQuantity({...item,quantity:3},2);assert.equal(store.readCart()[0].quantity,2);await store.removeCartItem({...item,quantity:2});assert.equal(store.readCart().length,0);await store.addCartItem(item);console.log('PASS account add, quantity, removal and wishlist');
 await assert.rejects(store.addOrderItemForAccount(B,{...item,quantity:1},150),/session changed/);
 await assert.rejects(store.addOrderItemForAccount(A,{...item,quantity:1},100),/price has changed/);
 assert.equal(account(A).items[0].quantity,2);
 await store.addOrderItemForAccount(A,{...item,quantity:1},150);assert.equal(account(A).items[0].quantity,3);
 await assert.rejects(store.addOrderItemForAccount(A,{...item,quantity:3},150),/stock/);
 console.log('PASS reorder owner, price, quantity and stock guards');
 account(A).items[0].quantity=4;store.refreshShopping();await wait();assert.equal(store.readCart()[0].quantity,4);console.log('PASS refresh receives remote update');
 identity=null;store.invalidateShopping();assert.equal(snap().status,'loading');await wait();assert.equal(snap().status,'guest');assert.equal(store.readCart().length,0);assert.equal(snap().wishlist.length,0);identity=B;store.invalidateShopping();await wait();assert.equal(snap().userId,B);await assert.rejects(store.addOrderItemForAccount(A,{...item,quantity:1},150),/session changed/);assert.equal(store.readCart().length,0);assert.equal(snap().wishlist.length,0);console.log('PASS logout/account isolation in client mock');
 failed=true;store.refreshShopping();await wait();assert.equal(snap().status,'unavailable');assert.equal(store.readCart().length,0);stop();console.log('PASS network failure does not masquerade as guest');})().catch(e=>{console.error(e);process.exitCode=1;});
