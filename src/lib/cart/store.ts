"use client";
import { useSyncExternalStore } from "react";
import { cartKey, cartSchema, MAX_CART_LINES, MAX_CART_QUANTITY, type CartItem, type CartQuote } from "./types";
import { shoppingResponseSchema, type ShoppingAction, type ShoppingResponse } from "@/lib/shopping/types";
import { notify } from "@/components/ui/toast";
const LEGACY = "novamart-cart-v1";
const KEY = "novamart-guest-cart-v2";
const AUTH_STORAGE = "novamart-auth-revision";
const AUTH = "novamart-auth-changed";
type Snapshot = {status:"loading"|"guest"|"customer"|"unavailable";userId:string|null;raw:string;wishlist:string[]};
const initial:Snapshot={status:"loading",userId:null,raw:"[]",wishlist:[]};
let state=initial;
let generation=0;
let queue:Promise<unknown>=Promise.resolve();
let refreshing=false;
const listeners=new Set<()=>void>();
function publish(next:Snapshot){if(next.status===state.status&&next.userId===state.userId&&next.raw===state.raw&&JSON.stringify(next.wishlist)===JSON.stringify(state.wishlist))return;state=next;listeners.forEach(fn=>fn());}
function subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};}
function enqueue<T>(fn:()=>Promise<T>):Promise<T>{const result=queue.then(fn,fn);queue=result.catch(()=>{});return result;}
export function parseCart(raw:string):CartItem[]{try{const result=cartSchema.safeParse(JSON.parse(raw));return result.success?result.data:[];}catch{return [];}}
export function useShoppingSnapshot(){return useSyncExternalStore(subscribe,()=>state,()=>initial);}
export function useCartSnapshot(){return useShoppingSnapshot().raw;}
export function readCart(){return parseCart(state.raw);}
type Guest={id:string;items:CartItem[]};
function readGuest():Guest|null{
  const raw=localStorage.getItem(KEY);
  if(raw){const obj=JSON.parse(raw) as Guest;if(typeof obj.id!=="string"||!cartSchema.safeParse(obj.items).success)throw new Error("Your browser cart could not be read.");return obj;}
  const items=parseCart(localStorage.getItem(LEGACY)??"[]");
  if(!items.length)return null;
  const guest={id:crypto.randomUUID(),items};localStorage.setItem(KEY,JSON.stringify(guest));return guest;
}
function writeGuest(items:CartItem[]){if(!cartSchema.safeParse(items).success)throw new Error("Cart limit reached.");localStorage.setItem(KEY,JSON.stringify({id:crypto.randomUUID(),items}));localStorage.removeItem(LEGACY);publish({status:"guest",userId:null,raw:JSON.stringify(items),wishlist:[]});}
async function withGuestLock<T>(fn:()=>Promise<T>):Promise<T>{return navigator.locks?await navigator.locks.request("novamart-guest-cart",fn):await fn();}
async function request(userId?:string,action?:ShoppingAction):Promise<ShoppingResponse>{
  const res=await fetch("/api/shopping",{cache:"no-store",credentials:"same-origin",...(action?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({userId,action})}:{}),signal:AbortSignal.timeout(12000)});
  const body=await res.json();if(!res.ok)throw new Error(typeof body.message==="string"?body.message:"Shopping account unavailable.");return shoppingResponseSchema.parse(body);
}
function guard(epoch:number){if(epoch!==generation)throw new Error("Your session changed. Please try again.");}
function apply(response:ShoppingResponse){if(!response.userId)throw new Error("Your session changed. Please try again.");publish({status:"customer",userId:response.userId,raw:JSON.stringify(response.state.items),wishlist:response.state.wishlist});}
async function sync(epoch:number){
  try{
    guard(epoch);
    if(/^\/(?:reset-password|auth\/reset-password)(?:\/|$)/.test(window.location.pathname)){publish(initial);return;}
    const response=await request();guard(epoch);
    if(!response.userId){const guest=await withGuestLock(async()=>readGuest());guard(epoch);publish({status:"guest",userId:null,raw:JSON.stringify(guest?.items??[]),wishlist:[]});return;}
    // Never show or mutate a previous customer's cart during account switching.
    if(state.userId!==response.userId)publish(initial);
    const accountId=response.userId;
    await withGuestLock(async()=>{
      guard(epoch);const guest=readGuest();
      // Re-read after taking the lock to avoid applying an older snapshot from another tab.
      if(!guest?.items.length){apply(response);return;}
      const current=await request();guard(epoch);if(current.userId!==accountId)throw new Error("Your session changed. Please try again.");
      const merged=await request(accountId,{kind:"merge",mergeId:guest.id,items:guest.items});
      if(merged.userId!==accountId)throw new Error("Your session changed. Please try again.");
      if(readGuest()?.id===guest.id){localStorage.removeItem(LEGACY);localStorage.removeItem(KEY);}
      guard(epoch);apply(merged);
      notify("success",merged.state.alreadyMerged?"This browser cart was already merged.":merged.state.adjusted?"Guest cart merged. Some quantities were limited by stock or cart capacity.":"Your guest cart has been merged with your account.",true);
    });
  }catch(error){if(epoch===generation)publish({...initial,status:"unavailable"});throw error;}
}
export function refreshShopping(){
  if(refreshing)return;refreshing=true;
  const epoch=generation;void enqueue(()=>sync(epoch)).catch(()=>{}).finally(()=>{refreshing=false;if(epoch!==generation)refreshShopping();});
}
export function invalidateShopping(){generation++;publish(initial);refreshShopping();}
export function startShoppingSync(){
  const onAuth=()=>{invalidateShopping();try{localStorage.setItem(AUTH_STORAGE,crypto.randomUUID());}catch{ /* Focus and polling also refresh identity. */ }};
  const onStorage=(event:StorageEvent)=>{if(event.key===AUTH_STORAGE||event.key===null||event.key?.startsWith("sb-"))invalidateShopping();else if(event.key===KEY||event.key===LEGACY)refreshShopping();};
  const onVisible=()=>{if(document.visibilityState==="visible")refreshShopping();};
  window.addEventListener(AUTH,onAuth);window.addEventListener("storage",onStorage);window.addEventListener("focus",refreshShopping);window.addEventListener("online",refreshShopping);document.addEventListener("visibilitychange",onVisible);
  const timer=window.setInterval(onVisible,15000);refreshShopping();
  return()=>{window.removeEventListener(AUTH,onAuth);window.removeEventListener("storage",onStorage);window.removeEventListener("focus",refreshShopping);window.removeEventListener("online",refreshShopping);document.removeEventListener("visibilitychange",onVisible);window.clearInterval(timer);};
}
export async function quoteCart(items:CartItem[],signal?:AbortSignal):Promise<CartQuote[]>{
  const res=await fetch("/api/cart/quote",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(items),cache:"no-store",signal});
  if(!res.ok)throw new Error("Unable to check availability. Please try again.");
  const data=await res.json() as {lines:CartQuote[]};if(!Array.isArray(data.lines)||data.lines.length!==items.length)throw new Error("Unable to verify your cart.");return data.lines;
}
async function mutate(action:ShoppingAction, expected?:{userId:string;price:number}){
  if(expected&&(state.status!=="customer"||state.userId!==expected.userId))throw new Error("Your session changed. Please try again.");
  const epoch=generation;const previous=state.userId;const previousStatus=state.status;
  return enqueue(async()=>{
    guard(epoch);await sync(epoch);guard(epoch);
    if(expected&&(state.status!=="customer"||state.userId!==expected.userId))throw new Error("Your session changed. Please try again.");
    if((previousStatus==="customer"||previousStatus==="guest")&&previous!==state.userId)throw new Error("Your session changed. Please try again.");
    if(state.status==="customer"&&state.userId){const account=state.userId;try{
      // Cart additions are not reservations; check the cumulative requested quantity before saving.
      if(action.kind==="add"||action.kind==="quantity"){
        const existing=parseCart(state.raw).find(row=>cartKey(row)===cartKey(action.item));
        const quantity=action.kind==="add"?(existing?.quantity??0)+action.item.quantity:action.quantity;
        if(quantity>MAX_CART_QUANTITY)throw new Error("The maximum quantity per item is 99.");
        if(quantity>(existing?.quantity??0)){const [line]=await quoteCart([{...action.item,quantity}],AbortSignal.timeout(12000));if(!line?.available)throw new Error(line?.message??"This item is unavailable.");if(expected&&line.price!==expected.price)throw new Error("The price has changed. Review your cart.");}
        guard(epoch);
      }
      const response=await request(account,action);guard(epoch);if(response.userId!==account)throw new Error("Your session changed.");apply(response);}catch(error){try{await sync(epoch);}catch{}throw error;}return;}
    if(state.status!=="guest")throw new Error("Shopping account unavailable. Please retry.");
    if(action.kind==="wishlist")throw new Error("Sign in to save your favourites.");
    if(action.kind==="merge")throw new Error("Sign in to merge your cart.");
    await withGuestLock(async()=>{
      guard(epoch);const items=readGuest()?.items??[];const item=action.item;const existing=items.find(row=>cartKey(row)===cartKey(item));
      if(action.kind!=="add"&&(!existing||existing.quantity!==item.quantity))throw new Error("Your cart changed. Please try again.");
      if(action.kind==="remove"){const identity=await request();guard(epoch);if(identity.userId)throw new Error("Your session changed. Please try again.");writeGuest(items.filter(row=>cartKey(row)!==cartKey(item)));return;}
      const quantity=action.kind==="add"?(existing?.quantity??0)+item.quantity:action.quantity;
      if(quantity>MAX_CART_QUANTITY)throw new Error("The maximum quantity per item is 99.");
      if(!existing&&items.length>=MAX_CART_LINES)throw new Error("Your cart is full. Remove an item first.");
      if(quantity>(existing?.quantity??0)){const [line]=await quoteCart([{...item,quantity}]);if(!line?.available)throw new Error(line?.message??"This item is unavailable.");}
      guard(epoch);const identity=await request();guard(epoch);if(identity.userId)throw new Error("Your session changed. Please try again.");
      writeGuest(existing?items.map(row=>cartKey(row)===cartKey(item)?{...item,quantity}:row):[...items,{...item,quantity}]);
    });
  });
}
export function addCartItem(item:CartItem){return mutate({kind:"add",item});}
export function addOrderItemForAccount(userId:string,item:CartItem,price:number){return mutate({kind:"add",item},{userId,price});}
export function removeCartItem(item:CartItem){return mutate({kind:"remove",item});}
export function changeCartQuantity(item:CartItem,quantity:number){return mutate({kind:"quantity",item,quantity});}
export function changeWishlist(productId:string,saved:boolean){return mutate({kind:"wishlist",productId,saved});}

// Capture an opaque guest cart version only when it matches the order items exactly.
export async function captureGuestCheckoutCart(items:CartItem[]):Promise<string|null>{
  return withGuestLock(async()=>{
    const guest=readGuest();if(!guest||guest.items.length!==items.length)return null;
    const quantities=new Map(guest.items.map(i=>[cartKey(i),i.quantity]));
    return items.every(i=>quantities.get(cartKey(i))===i.quantity)?guest.id:null;
  });
}
// Only called after the server confirms order finalization for a guest.
// Idempotent across repeated callbacks; preserve any newer browser cart.
export async function clearPaidGuestCart(id:string):Promise<void>{
  if(!id||!navigator.locks)return; // Without a cross-tab lock preserve the cart.
  const epoch=generation;
  await enqueue(async()=>{
    guard(epoch);
    await withGuestLock(async()=>{
      const identity=await request();guard(epoch);
      if(identity.userId||readGuest()?.id!==id)return;
      writeGuest([]);
    });
  });
}
