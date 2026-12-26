"use client";
import Link from "next/link";
import { useEffect,useRef,useState,type FormEvent } from "react";
import { ArrowRight,ChevronLeft,ChevronRight,CreditCard,Download,RefreshCw,Search,ShieldCheck,Package,Clock,CircleCheck,AlertCircle } from "lucide-react";
import { refreshShopping,useShoppingSnapshot } from "@/lib/cart/store";
import { paymentHistoryStatuses,paymentHistoryLabels,paymentHistoryPageSize,parsePaymentHistory,type PaymentHistory,type PaymentHistoryRow,type PaymentHistoryStatus } from "@/lib/checkout/payments/payment-history";
import { downloadReceipt,loadTestReceipt,receiptDate,receiptMoney } from "@/lib/checkout/orders/receipt";

function Loading(){
  return <div className="nma-card nmp-empty" role="status"><RefreshCw className="animate-spin" size={22} aria-hidden="true"/> Loading your payment history…</div>;
}
function HistoryError({message,retry}:{message:string;retry:()=>void}){
  return <div className="nma-card nmp-empty" role="alert"><AlertCircle size={27} aria-hidden="true"/><p>{message}</p><button className="nma-outline" onClick={retry}><RefreshCw size={16} aria-hidden="true"/> Try again</button></div>;
}
export default function CustomerPayments(){
  const shopping=useShoppingSnapshot();
  return <div className="nma-shell nmp-shell">
    <nav className="nma-breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={14} aria-hidden="true"/><Link href="/account">My account</Link><ChevronRight size={14} aria-hidden="true"/><span aria-current="page">Payment history</span></nav>
    {shopping.status==="customer"&&shopping.userId?<PaymentHistoryContent key={shopping.userId} userId={shopping.userId}/>:shopping.status==="loading"?<Loading/>:shopping.status==="guest"?<div className="nma-card nmp-empty"><h1>Sign in to view your payments</h1><Link href="/login" className="nma-primary">Sign in</Link></div>:<HistoryError message="We couldn’t confirm your account. Please try again." retry={refreshShopping}/>}
    <footer className="nma-footer"><span>NovaMart — Shop smarter. Live better.</span><span><ShieldCheck size={15} aria-hidden="true"/> Your payment details are protected.</span></footer>
  </div>;
}
function PaymentHistoryContent({userId}:{userId:string}){
  const [search,setSearch]=useState("");
  const [submitted,setSubmitted]=useState("");
  const [status,setStatus]=useState<PaymentHistoryStatus|"all">("all");
  const [page,setPage]=useState(1);
  const [version,setVersion]=useState(0);
  const [result,setResult]=useState<{key:string;data?:PaymentHistory;error?:string}|null>(null);
  const requestKey=JSON.stringify([submitted,status,page,version]);
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      try{
        const response=await fetch("/api/account/payments",{method:"POST",cache:"no-store",credentials:"same-origin",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({search:submitted,status,page}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});
        const body=await response.json();
        if(!response.ok)throw Error(typeof body?.message==="string"?body.message:"We couldn’t load your payments. Please try again.");
        if(body?.userId!==userId)throw Error("Your sign-in has changed. Please refresh the page.");
        const data=parsePaymentHistory(body.data);
        if(!data)throw Error("We couldn’t verify your payment history.");
        if(!controller.signal.aborted)setResult({key:requestKey,data});
      }catch(error){if(!controller.signal.aborted)setResult({key:requestKey,error:error instanceof Error?error.message:"We couldn’t load your payments. Please try again."});}
    }
    void load();
    return ()=>controller.abort();
  },[userId,submitted,status,page,version,requestKey]);
  const current=result?.key===requestKey?result:null;
  const data=current?.data;
  const pages=Math.min(10000,Math.max(1,Math.ceil((data?.total??0)/paymentHistoryPageSize)));
  const filtered=Boolean(search||submitted||status!=="all");
  const clear=()=>{setSearch("");setSubmitted("");setStatus("all");setPage(1);};
  function submit(event:FormEvent){event.preventDefault();setSubmitted(search.trim());setPage(1);setVersion(v=>v+1);}
  return <>
    <div className="nma-page-heading"><div><h1>Payment history</h1><p>View your payment attempts, their recorded status and available receipts.</p></div><Link href="/account/orders" className="nma-outline"><Package size={18} aria-hidden="true"/> My orders <ArrowRight size={16} aria-hidden="true"/></Link></div>
    <div className="nmp-notice"><ShieldCheck size={19} aria-hidden="true"/><div><strong>Test payments only</strong><p>No real money was charged. History shows the latest recorded status, not a live bank balance.</p></div></div>
    {data&&<div className="nmp-summary" aria-label="All your test payment attempts">
      <article className="nma-card nmp-stat"><span className="nmp-stat-icon"><CreditCard size={20} aria-hidden="true"/></span><div><span>Payment attempts</span><strong>{data.summary.attempts}</strong></div></article>
      <article className="nma-card nmp-stat"><span className="nmp-stat-icon"><CircleCheck size={21} aria-hidden="true"/></span><div><span>Confirmed</span><strong>{data.summary.confirmed}</strong></div></article>
      <article className="nma-card nmp-stat"><span className="nmp-stat-icon nmp-attention"><Clock size={21} aria-hidden="true"/></span><div><span>Under review</span><strong>{data.summary.review}</strong></div></article>
    </div>}
    <div className="nma-card nmo-filters">
      <form onSubmit={submit} className="nmo-search"><label htmlFor="nmp-search" className="nm-sr-only">Search payments</label><Search size={19} aria-hidden="true"/><input id="nmp-search" type="search" maxLength={150} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search order number or payment reference"/><button className="nma-primary" type="submit">Search</button></form>
      <label className="nmo-filter-label">Status <select value={status} onChange={e=>{setStatus(e.target.value as PaymentHistoryStatus|"all");setPage(1);}}><option value="all">All statuses</option>{paymentHistoryStatuses.map(s=><option key={s} value={s}>{paymentHistoryLabels[s]}</option>)}</select></label>
      {filtered&&<button className="nma-outline" onClick={clear}>Clear filters</button>}
      <button className="nma-outline" onClick={()=>setVersion(v=>v+1)} aria-label="Refresh payments" title="Refresh payments"><RefreshCw size={17} aria-hidden="true"/></button>
    </div>
    {!current?<Loading/>:current.error?<HistoryError message={current.error} retry={()=>setVersion(v=>v+1)}/>:data&&<>
      <div className="nmo-result-count" aria-live="polite">{data.total} payment {data.total===1?"attempt":"attempts"}{submitted?` matching “${submitted}”`:""}</div>
      {data.payments.length===0?<div className="nma-card nmp-empty"><CreditCard size={36} aria-hidden="true"/><h2>{data.total>0?"No payments on this page":filtered?"No matching payments":"No payment history yet"}</h2><p>{data.total>0?"Return to the first page.":filtered?"Try another reference or clear your filters.":"Your recorded test payment attempts will appear here."}</p>{data.total>0?<button className="nma-outline" onClick={()=>setPage(1)}>First page</button>:filtered?<button className="nma-outline" onClick={clear}>Clear filters</button>:<Link href="/products" className="nma-primary">Browse products <ArrowRight size={16} aria-hidden="true"/></Link>}</div>:
        <div className="nmo-list">{data.payments.map(payment=><PaymentCard key={payment.reference} userId={userId} payment={payment}/>)}</div>}
      {data.total>paymentHistoryPageSize&&<nav className="nmo-pagination" aria-label="Payment history pages"><button className="nma-outline" disabled={page<=1} onClick={()=>setPage(p=>p-1)}><ChevronLeft size={16} aria-hidden="true"/> Previous</button><span>Page {page} of {pages}</span><button className="nma-outline" disabled={page>=pages} onClick={()=>setPage(p=>p+1)}>Next <ChevronRight size={16} aria-hidden="true"/></button></nav>}
    </>}
  </>;
}
function PaymentCard({userId,payment}:{userId:string;payment:PaymentHistoryRow}){
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const active=useRef<AbortController|null>(null);
  useEffect(()=>()=>{active.current?.abort();active.current=null;},[]);
  async function download(){
    if(active.current||!payment.receiptAvailable)return;
    const controller=new AbortController();
    active.current=controller;setBusy(true);setMessage("");
    try{
      const answer=await loadTestReceipt(payment.reference,null,controller.signal);
      if(controller.signal.aborted)return;
      if(!answer||answer.userId!==userId||answer.receipt.orderNumber!==payment.orderNumber||answer.receipt.paymentReference!==payment.reference)
        throw Error("This receipt is not available right now.");
      downloadReceipt(answer.receipt);
    }catch{if(!controller.signal.aborted)setMessage("We couldn’t download your receipt. Refresh and try again.");}
    finally{if(active.current===controller){active.current=null;setBusy(false);}}
  }
  const uncertain=payment.status==="incomplete"||payment.status==="review_required";
  return <article className="nma-card nmp-card">
    <header className="nmp-card-head"><span className="nmo-product-icon"><CreditCard size={23} aria-hidden="true"/></span><div className="nmp-card-title"><strong>Paystack · Test payment</strong><span className="nmo-muted">{receiptDate(payment.attemptedAt)} WAT</span></div><div className="nmo-badges"><span className={`nmo-status nmp-status-${payment.status}`}>{paymentHistoryLabels[payment.status]}</span><span className="nmo-test">Test</span></div><div className="nmo-total"><span className="nmo-label">Attempted amount</span><strong>{receiptMoney(payment.amountKobo)}</strong></div></header>
    <dl className="nmp-references"><div><dt>Order number</dt><dd>{payment.orderNumber}</dd></div><div><dt>Payment reference</dt><dd>{payment.reference}</dd></div>{payment.verifiedAt&&<div><dt>Verification recorded</dt><dd>{receiptDate(payment.verifiedAt)} WAT</dd></div>}</dl>
    <footer className="nmp-card-footer">
      {uncertain?<p className="nmp-status-note">{payment.status==="review_required"?"The payment or order needs further confirmation. Do not pay again for this order.":"Completion has not been confirmed. Do not start another payment while its outcome is uncertain."}</p>:<p className="nmo-muted">{payment.receiptAvailable?"Verified test receipt available.":payment.status==="success"?"A receipt is not available for this payment.":"No confirmed receipt for this attempt."}</p>}
      <div className="nmp-actions"><Link className="nma-outline" href={`/account/orders?order=${encodeURIComponent(payment.orderNumber)}`}>View order <ChevronRight size={16} aria-hidden="true"/></Link>{payment.receiptAvailable&&<button className="nma-primary" disabled={busy} onClick={download}><Download size={16} aria-hidden="true"/> {busy?"Downloading…":"Download receipt"}</button>}</div>
    </footer>
    {message&&<p className="nmp-receipt-error" role="alert">{message}</p>}
  </article>;
}
