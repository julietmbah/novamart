"use client";
import Link from "next/link";
import { useRouter,useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Download, Package, RefreshCw, Search, ShoppingBag, ShoppingCart, ShieldCheck } from "lucide-react";
import { useShoppingSnapshot, refreshShopping, readCart, quoteCart, addOrderItemForAccount } from "@/lib/cart/store";
import { applyReorderQuotes, reorderRequests, sameReorderPlan, orderNumberPattern, orderStatuses, statusLabels, orderPageSize, type OrderCard, type OrderDetail, type OrderList, type OrderStatus, type ReorderRow } from "@/lib/checkout/orders/order-history";
import CustomerOrderTracking from "./customer-order-tracking";
import trackingStyles from "./customer-order-tracking.module.css";
import { hasDeliveryProgress } from "@/lib/checkout/orders/order-tracking";
import { downloadReceipt, parseReceipt, receiptDate, receiptMoney } from "@/lib/checkout/orders/receipt";

type Query={action:"list";search:string;status:OrderStatus|"all";page:number}|{action:"detail";orderNumber:string};
async function fetchOrders<T>(userId:string,query:Query,signal:AbortSignal):Promise<T>{
  let response:Response;
  try{response=await fetch("/api/account/orders",{method:"POST",cache:"no-store",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(query),signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])});}catch{throw Error("We couldn’t load your orders. Check your connection and try again.");}
  if(!response.ok)throw Error(response.status===401?"Please sign in again to view your orders.":response.status===404?"We couldn’t find that order in your account.":response.status===400?"Check your search and try again.":"We couldn’t load your orders. Please try again.");
  let body;
  try{body=await response.json();}catch{throw Error("We couldn’t load your orders. Please try again.");}
  if(body?.userId!==userId||!body.data||typeof body.data!=="object")throw Error("Your sign-in has changed. Please refresh the page.");
  return body.data as T;
}
function Status({status}:{status:OrderStatus}){return <span className={`nmo-status nmo-${status}`}>{statusLabels[status]}</span>;}
function TestMark(){return <span className="nmo-test">Test order</span>;}
export function CustomerOrdersLoading(){return <div className={trackingStyles.loading} role="status" aria-label="Loading your orders"><span className="nm-sr-only">Loading your orders…</span>{[1,2,3].map(i=><div className={"nma-card "+trackingStyles.loadingRow} key={i} aria-hidden="true"><span className="nmc-skeleton"/><span className="nmc-skeleton"/><span className="nmc-skeleton"/></div>)}</div>;}
function ErrorMessage({message,retry}:{message:string;retry:()=>void}){return <div className="nmo-empty nma-card" role="alert"><p>{message}</p><button className="nma-outline" onClick={retry}><RefreshCw size={16}/> Try again</button></div>;}

export default function CustomerOrders(){
  const shopping=useShoppingSnapshot();
  const params=useSearchParams();
  const reference=params.get("order");
  const initialOrder=reference&&orderNumberPattern.test(reference)?reference:null;
  return <div className="nma-shell nmo-shell">
    <nav className="nma-breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={14}/><Link href="/account">My account</Link><ChevronRight size={14}/><span aria-current="page">My orders</span></nav>
    {shopping.status==="customer"&&shopping.userId?<OrderHistory key={`${shopping.userId}:${initialOrder??""}`} userId={shopping.userId} initialOrder={initialOrder}/>:shopping.status==="loading"?<CustomerOrdersLoading/>:shopping.status==="guest"?<div className="nma-card nmo-empty"><h1>Sign in to view your orders</h1><Link className="nma-primary" href="/login">Sign in</Link></div>:<ErrorMessage message="We couldn’t confirm your account. Please try again." retry={refreshShopping}/>}
    <footer className="nma-footer"><span>NovaMart — Shop smarter. Live better.</span><span><ShieldCheck size={15}/> Your order details are protected.</span></footer>
  </div>;
}
function OrderHistory({userId,initialOrder}:{userId:string;initialOrder:string|null}){
  const router=useRouter();
  const [search,setSearch]=useState("");
  const [submitted,setSubmitted]=useState("");
  const [status,setStatus]=useState<OrderStatus|"all">("all");
  const [page,setPage]=useState(1);
  const [selected,setSelected]=useState<string|null>(initialOrder);
  const [version,setVersion]=useState(0);
  const [result,setResult]=useState<{key:string;data?:OrderList;error?:string}|null>(null);
  const requestKey=JSON.stringify([submitted,status,page,version]);
  const waitingForSearch=search.trim()!==submitted;
  useEffect(()=>{
    if(!waitingForSearch)return;
    const timer=setTimeout(()=>{setSubmitted(search.trim());setPage(1);},350);
    return ()=>clearTimeout(timer);
  },[search,waitingForSearch]);
  // Never display data belonging to a different query or account.
  useEffect(()=>{
    if(selected||waitingForSearch)return;
    const controller=new AbortController();
    fetchOrders<OrderList>(userId,{action:"list",search:submitted,status,page},controller.signal).then(data=>{
      if(!Array.isArray(data.orders)||!Number.isSafeInteger(data.total)||data.total<0)throw Error("We couldn’t load your orders.");
      if(!controller.signal.aborted)setResult({key:requestKey,data});
    }).catch((error:unknown)=>{if(!controller.signal.aborted)setResult({key:requestKey,error:error instanceof Error?error.message:"We couldn’t load your orders."});});
    return ()=>controller.abort();
  },[userId,submitted,status,page,version,requestKey,selected,waitingForSearch]);
  const current=!waitingForSearch&&result?.key===requestKey?result:null;
  const total=current?.data?.total??0;
  const pages=Math.min(10000,Math.max(1,Math.ceil(total/orderPageSize)));
  const clear=()=>{setSearch("");setSubmitted("");setStatus("all");setPage(1);};
  function submit(event:FormEvent){event.preventDefault();setSubmitted(search.trim());setPage(1);setVersion(v=>v+1);}
  if(selected)return <Detail key={selected} userId={userId} orderNumber={selected} back={()=>{setSelected(null);setVersion(v=>v+1);if(initialOrder)router.replace("/account/orders",{scroll:false});}}/>;
  return <>
    <div className="nma-page-heading"><div><h1>My orders</h1><p>View your purchases, follow their progress and find your receipts.</p></div><Link className="nma-outline" href="/products"><ShoppingBag size={18}/> Continue shopping</Link></div>
    <div className="nma-card nmo-filters">
      <form onSubmit={submit} className={"nmo-search "+trackingStyles.search}><label htmlFor="nmo-search" className="nm-sr-only">Search orders</label><Search size={19} aria-hidden="true"/><input id="nmo-search" type="search" value={search} maxLength={100} onChange={e=>setSearch(e.target.value)} placeholder="Order number, tracking reference or product"/></form>
      <label className="nmo-filter-label">Status <select value={status} onChange={e=>{setStatus(e.target.value as OrderStatus|"all");setPage(1);}}><option value="all">All statuses</option>{orderStatuses.map(s=><option key={s} value={s}>{statusLabels[s]}</option>)}</select></label>
      {(submitted||search||status!=="all")&&<button className="nma-outline" onClick={clear}>Clear filters</button>}
      <button className="nma-outline nmo-refresh" onClick={()=>setVersion(v=>v+1)} aria-label="Refresh orders" title="Refresh orders"><RefreshCw size={17}/></button>
    </div>
    {!current?<CustomerOrdersLoading/>:current.error?<ErrorMessage message={current.error} retry={()=>setVersion(v=>v+1)}/>:current.data&&<>
      <div className="nmo-result-count" aria-live="polite">{total} {total===1?"order":"orders"}{submitted?` matching “${submitted}”`:""}</div>
      {current.data.orders.length===0?<div className="nma-card nmo-empty"><Package size={40}/><h2>{total>0?"No orders on this page":submitted||status!=="all"?"No matching orders":"You haven’t placed an order yet"}</h2><p>{total>0?"Return to the first page.":submitted||status!=="all"?"Try another search or clear your filters.":"Your orders will appear here after checkout."}</p>{total>0?<button className="nma-outline" onClick={()=>setPage(1)}>First page</button>:submitted||status!=="all"?<button className="nma-outline" onClick={clear}>Clear filters</button>:<Link className="nma-primary" href="/products">Browse products <ArrowRight size={16}/></Link>}</div>:
      <div className="nmo-list">{current.data.orders.map(order=><OrderRow key={order.orderNumber} order={order} open={()=>setSelected(order.orderNumber)}/>)}</div>}
      {total>orderPageSize&&<nav className="nmo-pagination" aria-label="Order history pages"><button className="nma-outline" disabled={page===1} onClick={()=>setPage(p=>p-1)}><ChevronLeft size={16}/> Previous</button><span>Page {page} of {pages}</span><button className="nma-outline" disabled={page>=pages} onClick={()=>setPage(p=>p+1)}>Next <ChevronRight size={16}/></button></nav>}
    </>}
  </>;
}
function OrderRow({order,open}:{order:OrderCard;open:()=>void}){
  return <article className="nma-card nmo-order">
    <div className="nmo-order-head"><div><span className="nmo-label">Order number</span><strong className="nmo-ref">{order.orderNumber}</strong><span className="nmo-muted">{receiptDate(order.createdAt)} WAT</span></div><div className="nmo-badges"><Status status={order.status}/>{order.testMode&&<TestMark/>}</div></div>
    <div className="nmo-order-body"><span className="nmo-product-icon"><Package size={24}/></span><div className="nmo-product-preview">{order.preview.map((item,i)=><strong key={i}>{item.name} <span>× {item.quantity}</span></strong>)}<span className="nmo-muted">{order.itemCount} {order.itemCount===1?"item":"items"} in order</span></div><div className="nmo-total"><span className="nmo-label">Order total</span><strong>{receiptMoney(order.totalKobo)}</strong></div><button className="nma-outline" onClick={open}>{hasDeliveryProgress(order.status)?"Track order":"View order"} <ChevronRight size={16}/></button></div>
  </article>;
}
function Detail({userId,orderNumber,back}:{userId:string;orderNumber:string;back:()=>void}){
  const [version,setVersion]=useState(0);
  const [result,setResult]=useState<{version:number;data?:OrderDetail;error?:string}|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    fetchOrders<OrderDetail>(userId,{action:"detail",orderNumber},controller.signal).then(data=>{
      if(data.orderNumber!==orderNumber||!Array.isArray(data.items))throw Error("We couldn’t load this order.");
      if(!controller.signal.aborted)setResult({version,data});
    }).catch((error:unknown)=>{if(!controller.signal.aborted)setResult({version,error:error instanceof Error?error.message:"We couldn’t load this order."});});
    return ()=>controller.abort();
  },[userId,orderNumber,version]);
  const active=result?.version===version?result:null;
  const order=active?.data;
  const receipt=order&&parseReceipt(order.receipt);
  return <>
    <button className="nmo-back" onClick={back}><ArrowLeft size={18}/> Back to my orders</button>
    <div className="nma-page-heading"><div><h1>Order details</h1><p className="nmo-ref">{orderNumber}</p></div><button className="nma-outline" onClick={()=>setVersion(v=>v+1)}><RefreshCw size={17}/> Refresh updates</button></div>
    {!active?<CustomerOrdersLoading/>:active.error?<ErrorMessage message={active.error} retry={()=>setVersion(v=>v+1)}/>:order&&<>
      <div className="nma-card nmo-detail-banner"><span className="nmo-product-icon"><Package size={26}/></span><div><div className="nmo-badges"><Status status={order.status}/>{order.testMode&&<TestMark/>}</div><p>{order.testMode?"Test order. No real money was charged and no items will be shipped.":order.status==="unpaid"?"Payment was not completed. Check the payment status before making another payment.":"Your latest recorded order status."}</p></div><div className="nmo-total"><span className="nmo-label">Order total</span><strong>{receiptMoney(order.totalKobo)}</strong></div></div>
      <CustomerOrderTracking order={order}/>
      <div className="nmo-detail-grid">
        <section className="nma-card nmo-panel"><h2>Items ordered</h2>{order.items.map(item=><div className="nmo-item" key={item.id}><span className="nmo-product-icon"><Package size={22}/></span><div><strong>{item.name}</strong>{Object.values(item.options).length>0&&<small>{Object.values(item.options).join(" / ")}</small>}<small>Quantity: {item.quantity} · {receiptMoney(item.unitPriceKobo)} each</small></div><strong>{receiptMoney(item.lineTotalKobo)}</strong></div>)}<dl className="nmo-costs"><div><dt>Subtotal</dt><dd>{receiptMoney(order.subtotalKobo)}</dd></div><div><dt>Delivery</dt><dd>{receiptMoney(order.shippingKobo)}</dd></div><div><dt>Total {order.testMode?"(test)":""}</dt><dd>{receiptMoney(order.totalKobo)}</dd></div></dl>
        {["confirmed","processing","shipped","delivered"].includes(order.status)&&<Reorder userId={userId} order={order}/>}</section>
        <div className="nmo-side">

          <section className="nma-card nmo-panel"><h2>Delivery details</h2><strong>{order.recipientName}</strong><p>{order.deliveryAddress}</p><span className="nmo-muted">{order.shippingMethod}</span></section>
          <section className="nma-card nmo-panel"><h2>Receipt</h2>{receipt&&receipt.orderNumber===order.orderNumber?<><p className="nmo-ref">{receipt.receiptNumber}</p><button className="nma-primary nma-full" onClick={()=>downloadReceipt(receipt)}><Download size={17}/> Download receipt</button></>:<p className="nmo-muted">A receipt is not available for this order.</p>}</section>
        </div>
      </div>
    </>}
  </>;
}

async function prepareReorder(order:OrderDetail):Promise<ReorderRow[]>{
  const cart=readCart();
  const rows=reorderRequests(order.items,cart);
  const requests=rows.filter(r=>!r.reason).map(r=>r.requested);
  const quotes=requests.length?await quoteCart(requests,AbortSignal.timeout(12000)):[];
  return applyReorderQuotes(rows,quotes,cart);
}
function Reorder({userId,order}:{userId:string;order:OrderDetail}){
  const [plan,setPlan]=useState<ReorderRow[]|null>(null);
  const [working,setWorking]=useState(false);
  const [message,setMessage]=useState("");
  const [finished,setFinished]=useState(false);
  const busy=useRef(false);
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  async function preview(){
    if(busy.current)return;
    busy.current=true;setWorking(true);setMessage("");setPlan(null);
    try{setPlan(await prepareReorder(order));}catch{setMessage("We couldn’t check current prices and stock. Please try again.");}
    finally{busy.current=false;setWorking(false);}
  }
  async function add(){
    if(!plan||busy.current||finished)return;
    busy.current=true;setWorking(true);setMessage("");
    try{
      const latest=await prepareReorder(order);
      if(!mounted.current)return;
      if(!sameReorderPlan(plan,latest)){setPlan(latest);setMessage("Prices, stock or your cart have changed. Review the updated items before continuing.");return;}
      let count=0;let stopped=false;
      // Each cart write is guarded by the original account and the reviewed price.
      for(const row of latest){
        if(!mounted.current)return;
        if(row.price===null||row.reason)continue;
        try{await addOrderItemForAccount(userId,{productId:row.item.productId,variantId:row.item.variantId,quantity:row.item.quantity},row.price);count+=row.item.quantity;}
        catch{stopped=true;break;}
      }
      setFinished(true);
      setMessage(stopped?`${count} item(s) confirmed added. Some items could not be confirmed. Review your cart before trying again.`:`${count} ${count===1?"item added":"items added"} to your cart. Review your cart before checking out.`);
    }catch{setMessage("We couldn’t confirm the latest stock and prices. Please review your cart before trying again.");}
    finally{busy.current=false;setWorking(false);}
  }
  return <div className="nmo-reorder">
    <h3>Buy again</h3><p>Select this option to check today’s prices and availability. No payment will be made.</p>
    {!plan&&!finished&&<button className="nma-outline" disabled={working} onClick={preview}><ShoppingCart size={17}/>{working?"Checking items…":"Check availability"}</button>}
    {plan&&!finished&&<><div className="nmo-reorder-list">{plan.map(row=><div key={row.item.id}><strong>{row.item.name} × {row.item.quantity}</strong>{row.reason?<small>{row.reason}</small>:<small>Current price: {receiptMoney(row.price!)} each{row.price!==row.item.unitPriceKobo?` (previously ${receiptMoney(row.item.unitPriceKobo)})`:""}</small>}</div>)}</div><div className="nmo-actions"><button className="nma-primary" disabled={working||!plan.some(r=>r.price!==null&&!r.reason)} onClick={add}>{working?"Checking cart…":"Add available items to cart"}</button><button className="nma-outline" disabled={working} onClick={preview}>Check again</button></div></>}
    {message&&<p role="status" className="nmo-feedback">{message}</p>}
    {finished&&<Link href="/cart" className="nma-primary">View cart <ArrowRight size={16}/></Link>}
  </div>;
}
