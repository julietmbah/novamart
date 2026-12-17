"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowLeft, ArrowRight, ChevronRight, ShoppingBag, Minus, Plus, Trash2, RefreshCw, LoaderCircle, ShieldCheck, Truck, AlertCircle } from "lucide-react";
import CatalogueImage from "@/components/catalogue/catalogue-image";
import { money } from "@/lib/catalogue/types";
import { cartKey, type CartQuote, type CartItem } from "@/lib/cart/types";
import { parseCart, useShoppingSnapshot, refreshShopping, quoteCart, removeCartItem, changeCartQuantity } from "@/lib/cart/store";
import { notify } from "@/components/ui/toast";

import { stockClass,stockLabel,STOCK_REFRESH_MS } from "@/lib/catalogue/availability";

const subscribeHydration = () => () => {};
const clientReady = () => true;
const serverReady = () => false;
function cartErrorMessage(error:unknown,fallback:string) {
  if(!(error instanceof Error))return fallback;
  const message=error.message;
  const stock=message.match(/^Only (\d+) available\. Reduce the quantity\.$/);
  if(stock)return `Only ${stock[1]} left in stock. Please reduce the quantity.`;
  if(message.startsWith("Your session changed"))return "Your sign-in status changed. Refresh the page and try again.";
  if(message.startsWith("Your cart changed"))return "Your cart has changed. Refresh the page and try again.";
  if(message==="Not enough stock for this selection.")return "There aren't enough items in stock. Please reduce the quantity.";
  if(message==="Out of stock.")return "This item is out of stock.";
  if(message==="This selection is no longer available."||message==="This item is unavailable.")return "This item is no longer available.";
  if(message==="Cart limit reached."||message==="Your cart is full. Remove an item first.")return "Your cart is full. Remove an item to continue.";
  if(message==="The maximum quantity per item is 99.")return "You can add up to 99 of each item.";
  return fallback;
}

function CartSkeleton() {
  return <div className="nmb-layout" aria-busy="true" aria-label="Loading your cart"><section className="nmb-items"><div className="nmc-skeleton nmb-skeleton-title"/><div className="nmb-line nmb-skeleton-line"><div className="nmc-skeleton nmb-skeleton-photo"/><div className="nmb-skeleton-copy"><div className="nmc-skeleton"/><div className="nmc-skeleton"/><div className="nmc-skeleton"/></div><div className="nmc-skeleton nmb-skeleton-total"/></div></section><aside className="nmb-summary"><div className="nmc-skeleton nmb-skeleton-title"/><div className="nmc-skeleton nmb-skeleton-summary"/><div className="nmc-skeleton nmb-skeleton-summary"/><div className="nmc-skeleton nmb-skeleton-summary"/></aside></div>;
}
export default function CartContent() {
  const hydrated = useSyncExternalStore(subscribeHydration,clientReady,serverReady);
  const shopping=useShoppingSnapshot();
  const raw=shopping.raw;
  const items=useMemo(()=>parseCart(raw),[raw]);
  const count=items.reduce((sum,item)=>sum+item.quantity,0);
  const [revision,setRevision]=useState(0);
  const [quote,setQuote]=useState<{raw:string;revision:number;lines:CartQuote[];error:string}|null>(null);
  const [pending,setPending]=useState<string|null>(null);
  const busy=useRef(false);
  useEffect(()=>{
    if (!items.length) return;
    const controller=new AbortController();let busy=false;
    function refresh(){
      if(busy||controller.signal.aborted||document.visibilityState!=="visible")return;
      busy=true;
      const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]);
      quoteCart(items,signal).then(lines=>{if(!controller.signal.aborted)setQuote({raw,revision,lines,error:""});}).catch(()=>{if(!controller.signal.aborted)setQuote(previous=>({raw,revision,lines:previous?.lines??[],error:"We couldn’t check your cart. Please try again."}));}).finally(()=>{busy=false;});
    }
    refresh();const timer=window.setInterval(refresh,STOCK_REFRESH_MS);
    window.addEventListener("focus",refresh);window.addEventListener("online",refresh);window.addEventListener("pageshow",refresh);document.addEventListener("visibilitychange",refresh);
    return ()=>{controller.abort();window.clearInterval(timer);window.removeEventListener("focus",refresh);window.removeEventListener("online",refresh);window.removeEventListener("pageshow",refresh);document.removeEventListener("visibilitychange",refresh);};
  },[raw,items,revision]);
  const current=quote?.raw===raw&&quote.revision===revision?quote:null;
  const verified=Boolean(current&&!current.error);
  const lines=verified?current!.lines:[];
  const allAvailable=items.length>0&&lines.length===items.length&&lines.every(line=>line.available);
  const subtotal=lines.reduce((sum,line)=>sum+(line.available?(line.price??0)*line.quantity:0),0);
  const savings=lines.reduce((sum,line)=>sum+(line.available?Math.max(0,(line.compareAtPrice??0)-(line.price??0))*line.quantity:0),0);
  async function change(item:CartItem, quantity:number) {
    if(busy.current)return;busy.current=true;setPending(cartKey(item));
    try {await changeCartQuantity(item,quantity);notify("success","Cart updated.");}
    catch(error){notify("error",cartErrorMessage(error,"We couldn’t update your cart. Please try again."));}
    finally{busy.current=false;setPending(null);}
  }
  async function remove(item:CartItem) { if(busy.current)return;busy.current=true;setPending(cartKey(item));try{await removeCartItem(item);notify("success","Item removed from your cart.");}catch(error){notify("error",cartErrorMessage(error,"We couldn’t remove this item. Please try again."));}finally{busy.current=false;setPending(null);} }
  const initialLoading=!hydrated||shopping.status==="loading"||(items.length>0&&!current&&!items.some(item=>quote?.lines.some(line=>cartKey(line)===cartKey(item))));
  return <>
    <nav className="nmc-breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={14}/><Link href="/products">Shop</Link><ChevronRight size={14}/><span aria-current="page">Shopping cart</span></nav>
    <div className="nmb-heading"><div><span className="nmc-overline">YOUR CART</span><h1>Shopping cart</h1><p className="nmc-muted">Review your items before checking out.</p></div><Link className="nmb-back" href="/products"><ArrowLeft size={17}/> Continue shopping</Link></div>
    {initialLoading?<CartSkeleton/>:shopping.status==="unavailable"?<section className="nmb-empty" role="alert"><AlertCircle size={36}/><h2>We couldn’t load your cart</h2><p>Your saved items are still in your cart. Check your internet connection and try again.</p><button type="button" className="nm-button nm-primary" onClick={refreshShopping}>Try again <RefreshCw size={16}/></button></section>:!items.length?<section className="nmb-empty"><div className="nmb-empty-icon"><ShoppingBag size={38} strokeWidth={1.5}/></div><h2>Your cart is empty</h2><p>Find something you love and add it to your cart.</p><Link href="/products" className="nm-button nm-primary">Continue shopping <ArrowRight size={17}/></Link></section>:<div className="nmb-layout">
      <section className="nmb-items" aria-label="Cart items" aria-busy={!current}>
        <div className="nmb-panel-heading"><div><h2>Items in your cart <span className="nmb-item-count">{count}</span></h2><p>{items.length} {items.length===1?"product option":"product options"}</p></div><button type="button" className="nmb-refresh" onClick={()=>{refreshShopping();setRevision(v=>v+1);}} disabled={!current||pending!==null}><RefreshCw size={16} className={!current?"nmb-spin":undefined}/> Refresh</button></div>
        {!current?<div className="nmb-loading" role="status"><LoaderCircle size={17} className="nmb-spin"/> Checking current prices and stock…</div>:current.error?<div className="nmb-feedback nmb-error" role="alert"><AlertCircle size={17}/>{current.error} <button type="button" onClick={()=>setRevision(v=>v+1)}>Try again</button></div>:null}
        {items.map(item=>{const line=(verified?lines:quote?.lines??[]).find(row=>cartKey(row)===cartKey(item));const title=line?.name??(verified?"Item no longer available":"We couldn’t load this item’s details");return <article className="nmb-line" key={cartKey(item)}>
          <div className="nmb-image">{line?.slug?<Link href={`/products/${line.slug}`} aria-label={`View ${title}`}><CatalogueImage src={line.image} alt={title} sizes="120px"/></Link>:<CatalogueImage src={line?.image} alt={title} sizes="120px"/>}</div>
          <div className="nmb-line-info"><h3>{line?.slug?<Link href={`/products/${line.slug}`}>{title}</Link>:title}</h3>{line&&Object.keys(line.options).length>0&&<div className="nmb-options">{Object.entries(line.options).map(([key,value])=><span className="nmb-option" key={key}>{key}: <b>{value}</b></span>)}</div>}
            {verified&&line?.price!=null&&<div className="nmc-price"><strong>{money(line.price)}</strong>{line.compareAtPrice!=null&&line.compareAtPrice>line.price&&<del>{money(line.compareAtPrice)}</del>}<small>each</small></div>}
            {verified&&line?.message?<p className="nmb-error" role="status">{line.message}</p>:verified&&line?.available?<p className={stockClass(line.stock)}><span/>{stockLabel(line.stock)}</p>:null}
            <div className="nmb-line-controls"><div className="nmb-stepper" role="group" aria-label={`Quantity for ${title}`}><button type="button" aria-label={`Decrease quantity for ${title}`} disabled={pending!==null||item.quantity<=1} onClick={()=>void change(item,item.quantity-1)}><Minus size={16}/></button><span aria-live="polite">{item.quantity}</span><button type="button" aria-label={`Increase quantity for ${title}`} disabled={pending!==null||!verified||!line?.available||item.quantity>=Math.min(line.stock,99)} onClick={()=>void change(item,item.quantity+1)}><Plus size={16}/></button></div><button type="button" className="nmb-remove" disabled={pending!==null} aria-label={`Remove ${title}`} title={`Remove ${title}`} onClick={()=>void remove(item)}><Trash2 size={17}/><span>Remove</span></button>{pending===cartKey(item)&&<LoaderCircle size={16} className="nmb-spin"/>}</div>
          </div><div className="nmb-line-total"><span>Item total</span><strong>{verified&&line?.price!=null?money(line.price*item.quantity):"—"}</strong></div>
        </article>;})}
      </section>
      <aside className="nmb-summary" aria-label="Order summary"><h2>Order summary</h2><p className="nmc-muted">{count} {count===1?"item":"items"} in your cart</p><div className="nmb-summary-row"><span>Items total (in stock)</span><strong>{verified?money(subtotal):"—"}</strong></div><div className="nmb-summary-row nmb-savings"><span>You saved</span><strong>{verified?money(savings):"—"}</strong></div><div className="nmb-summary-row"><span><Truck size={16}/> Delivery</span><span>Calculated at checkout</span></div><div className="nmb-summary-row nmb-summary-total"><span>Subtotal</span><strong>{allAvailable?money(subtotal):"—"}</strong></div>{verified&&!allAvailable&&<p className="nmb-feedback nmb-error"><AlertCircle size={17}/> Remove unavailable items or reduce quantities to continue.</p>}<div className="nmb-checkout-note"><ShieldCheck size={20}/><p><strong>Before you check out</strong><span>We’ll check prices and availability again before you pay.</span></p></div>{allAvailable&&pending===null?<Link href="/checkout" className="nm-button nm-primary">Checkout <ArrowRight size={17}/></Link>:<button type="button" className="nm-button nm-primary" disabled>Checkout <ArrowRight size={17}/></button>}<small>{shopping.status==="customer"?"Saved to your account. Items may sell out before you pay.":"Saved on this device. Items may sell out before you pay."}</small></aside>
    </div>}
  </>;
}
