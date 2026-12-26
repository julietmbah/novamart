"use client";
import { useEffect,useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { CreditCard,CheckCircle,AlertCircle,Download,Printer,ShoppingBag,Truck } from 'lucide-react';
import { paymentRequest,paymentStorageKey,referencePattern,guestPaymentCartKey,finalizedTestOrder } from '@/lib/checkout/payments/payment';
import { clearPaidGuestCart,refreshShopping,useShoppingSnapshot } from '@/lib/cart/store';
import { resetMatchingOrderAttempt } from '@/lib/checkout/orders/order';
import { downloadReceipt,loadTestReceipt,receiptDate,receiptHtml,receiptMoney,type TestReceipt } from '@/lib/checkout/orders/receipt';


type State='checking'|'success'|'failed'|'pending'|'unknown';
type Result={reference:string;attempt:number;scope:string;state:State;message?:string;finalized?:boolean;receipt?:TestReceipt};

function ReceiptCard({receipt,onRefresh}:{receipt:TestReceipt;onRefresh:()=>void}){
  const [actionError,setActionError]=useState('');
  function download(){
    try{downloadReceipt(receipt);setActionError('');}
    catch{setActionError('We couldn’t download your receipt. Please try again.');}
  }
  function print(){
    try{
      const url=URL.createObjectURL(new Blob([receiptHtml(receipt)],{type:'text/html;charset=utf-8'}));
      const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener noreferrer';document.body.append(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
      setActionError('');
    }catch{setActionError('Please download your receipt and open it to print or save as PDF.');}
  }
  return <div className="nmr-layout">
    <section className={`nmco-panel nmr-hero`} aria-labelledby="confirmation-title">
      <span className="nmr-check"><CheckCircle size={32} aria-hidden="true"/></span>
      <div className="nmr-hero-copy"><span className="nmr-test">TEST ORDER</span><h1 id="confirmation-title">Thank you! Your order is confirmed.</h1><p>Your test payment was successful. No real money was charged, and this order will not be shipped.</p></div>
      <div className="nmr-amount"><span>Order total</span><strong>{receiptMoney(receipt.totalKobo)}</strong><span className="nmr-paid">Payment confirmed</span></div>
    </section>
    <div className="nmr-grid">
      <section className="nmco-panel" aria-labelledby="order-details-title">
        <div className="nmr-heading"><span className="nmr-icon"><ShoppingBag size={20} aria-hidden="true"/></span><div><h2 id="order-details-title">Order summary</h2><p>{receipt.items.reduce((n,item)=>n+item.quantity,0)} {receipt.items.reduce((n,item)=>n+item.quantity,0)===1?'item':'items'}</p></div></div>
        <ul className="nmr-items">{receipt.items.map(item=><li key={item.id} className="nmr-item"><div><strong>{item.name}</strong>{Object.values(item.options).length>0&&<small>{Object.values(item.options).join(' / ')}</small>}<small>Quantity: {item.quantity} · {receiptMoney(item.unitPriceKobo)} each</small></div><strong>{receiptMoney(item.lineTotalKobo)}</strong></li>)}</ul>
        <dl className="nmr-totals"><div><dt>Subtotal</dt><dd>{receiptMoney(receipt.subtotalKobo)}</dd></div><div><dt>Delivery</dt><dd>{receiptMoney(receipt.shippingKobo)}</dd></div><div className="nmr-total"><dt>Total (test)</dt><dd>{receiptMoney(receipt.totalKobo)}</dd></div></dl>
      </section>
      <div className="nmr-side">
        <section className="nmco-panel" aria-labelledby="receipt-details-title">
          <h2 id="receipt-details-title">Receipt details</h2>
          <dl className="nmr-details"><div><dt>Receipt number</dt><dd>{receipt.receiptNumber}</dd></div><div><dt>Order number</dt><dd>{receipt.orderNumber}</dd></div><div><dt>Payment reference</dt><dd>{receipt.paymentReference}</dd></div><div><dt>Paid on</dt><dd>{receiptDate(receipt.paidAt)} (WAT)</dd></div><div><dt>Payment method</dt><dd>Paystack · Card (test)</dd></div></dl>
          <div className="nmr-buttons"><button type="button" className="nm-button nm-primary" onClick={download}><Download size={16} aria-hidden="true"/> Download receipt</button><button type="button" className="nm-button nmco-secondary" onClick={print}><Printer size={16} aria-hidden="true"/> Open print version</button></div>
          <p className="nmr-helper">Open the print version and use your browser’s Print command to save a PDF.</p>{actionError&&<p className="nmco-error" role="alert">{actionError}</p>}
        </section>
        <section className="nmco-panel"><div className="nmr-heading"><span className="nmr-icon"><Truck size={20} aria-hidden="true"/></span><div><h2>Delivery details</h2><p>{receipt.shippingMethod}</p></div></div><p className="nmr-address"><strong>{receipt.recipientName}</strong><br/>{receipt.deliveryAddress}</p><p className="nmr-helper">This is a test order. No delivery will take place.</p></section>
      </div>
    </div>
    <div className="nmr-footer"><Link href="/products" className="nm-button nm-primary">Continue shopping</Link><button type="button" className="nm-button nmco-secondary" onClick={onRefresh}>Refresh receipt</button></div>
  </div>;
}

export default function PaymentReturn(){
  const params=useSearchParams();
  const reference=params.get('reference')??params.get('trxref')??'';
  const shopping=useShoppingSnapshot();
  // Avoid displaying a receipt from a previous account after auth changes.
  const scope=shopping.status==='customer'?shopping.userId:shopping.status==='guest'?'guest':null;
  const [attempt,setAttempt]=useState(0);
  const [result,setResult]=useState<Result|null>(null);
  const current=result?.reference===reference&&result.attempt===attempt&&result.scope===scope?result:null;
  const state:State=current?.state??(shopping.status==='unavailable'?'unknown':'checking');

  useEffect(()=>{
    if(!scope)return;
    let active=true;
    const controller=new AbortController();
    const owner=scope==='guest'?null:scope;
    const publish=(next:Omit<Result,'reference'|'attempt'|'scope'>)=>{if(active)setResult({reference,attempt,scope,...next});};
    async function cleanFinalized(key:string|null){
      if(!active)return;
      try{
        if(key&&owner===null){
          const cartId=sessionStorage.getItem(guestPaymentCartKey(reference));
          if(cartId){await clearPaidGuestCart(cartId);sessionStorage.removeItem(guestPaymentCartKey(reference));}
          resetMatchingOrderAttempt('guest',key,sessionStorage);
        }else if(key&&owner)resetMatchingOrderAttempt(owner,key,sessionStorage);
      }catch{/* Already confirmed; a browser storage failure cannot undo payment. */}
      if(active)refreshShopping();
    }
    async function check(){
      if(!referencePattern.test(reference)){publish({state:'unknown',message:'We couldn’t find this payment.'});return;}
      let key:string|null=null;
      try{key=sessionStorage.getItem(paymentStorageKey(reference));}catch{/* Registered customers may use their account. */}
      try{
        // Webhooks may have confirmed the order before the customer returns.
        // Use the authorized, finalized database receipt without recharging.
        let saved:Awaited<ReturnType<typeof loadTestReceipt>>=null;
        try{saved=await loadTestReceipt(reference,key,controller.signal);}catch{/* Verification still works if receipt lookup is temporarily unavailable. */}
        if(!active)return;
        if(saved&&saved.userId===owner){
          publish({state:'success',finalized:true,receipt:saved.receipt});await cleanFinalized(saved.attemptMatches?key:null);return;
        }
        if(!key){publish({state:'unknown',message:'Open this page in the account and browser tab you used to pay.'});return;}
        const value=await paymentRequest('verify',{key,reference}) as {state?:unknown;orderFinalized?:unknown;userId?:unknown}|null;
        if(!active)return;
        const next=value?.state;
        const finalized=finalizedTestOrder(value);
        if(finalized&&value?.userId===owner){
          publish({state:'success',finalized:true});
          await cleanFinalized(key);
          try{
            const updated=await loadTestReceipt(reference,key,controller.signal);
            if(updated?.userId===owner)publish({state:'success',finalized:true,receipt:updated.receipt});
          }catch{/* Payment remains confirmed; the user can retry receipt loading. */}
          return;
        }
        if(next==='success'&&value?.userId!==owner){publish({state:'unknown',message:'Your sign-in has changed. Please check again.'});return;}
        publish({state:next==='success'||next==='failed'||next==='pending'?next:'unknown',finalized:false});
      }catch(error){
        publish({state:'unknown',message:error instanceof Error&&error.name==='PaymentRequestError'?error.message:'We couldn’t check your payment. Please check again before trying another payment.'});
      }
    }
    void check();return()=>{active=false;controller.abort();};
  },[reference,attempt,scope]);

  if(state==='success'&&current?.receipt)return <ReceiptCard key={`${scope}:${reference}`} receipt={current.receipt} onRefresh={()=>setAttempt(v=>v+1)}/>;
  const Icon=state==='success'&&current?.finalized?CheckCircle:state==='failed'||state==='unknown'?AlertCircle:CreditCard;
  return <section className="nmco-panel nmco-empty" aria-live="polite"><Icon size={38}/><span className="nmco-kicker">TEST PAYMENT</span><h1 className="text-2xl font-extrabold tracking-tight">{state==='success'?(current?.finalized?'Your order is confirmed':'Payment received — order under review'):state==='failed'?'Payment not completed':state==='checking'?'Checking your payment…':state==='pending'?'Payment is not confirmed yet':'We couldn’t confirm your payment'}</h1><p>{state==='success'?(current?.finalized?'Your order is confirmed. We couldn’t load the receipt yet; check again. No real money was charged.':'Your test payment was received, but your order needs further confirmation. Please do not pay again.'):state==='failed'?'Your payment was not completed. Check again before attempting another payment for this order.':state==='checking'?'We’re checking your payment status.':state==='pending'?'Your payment is still being checked. Please check again before trying another payment.':current?.message??'Please check your connection and try again.'}</p>{referencePattern.test(reference)&&<div className="nmco-review"><div><h3>Payment reference</h3><p className="break-all">{reference}</p></div></div>}<div className="nmco-actions"><Link className="nm-button nmco-secondary" href="/products">Continue shopping</Link><button type="button" className="nm-button nm-primary" disabled={state==='checking'} onClick={()=>{if(shopping.status==='unavailable')refreshShopping();setAttempt(v=>v+1);}}>{state==='success'&&current?.finalized?'Load receipt':'Check again'}</button></div></section>;
}
