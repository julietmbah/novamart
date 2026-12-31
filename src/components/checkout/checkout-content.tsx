"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronRight, CreditCard, Lock, MapPin, Package, ShieldCheck, ShoppingBag, Truck, AlertCircle, RefreshCw } from "lucide-react";
import CatalogueImage from "@/components/catalogue/catalogue-image";
import { money } from "@/lib/catalogue/types";
import { cartKey, type CartQuote } from "@/lib/cart/types";
import { parseCart, quoteCart, refreshShopping, useShoppingSnapshot, captureGuestCheckoutCart } from "@/lib/cart/store";
import { NIGERIAN_STATES, blankDelivery, deliveryError, normalizeNigerianDeliveryPhone, loadDeliveryOptions, sameDeliveryOption, deliveryEstimate, type DeliveryDetails, type ShippingMethod } from "@/lib/checkout/shipping/delivery";

import CheckoutSignIn from "./checkout-sign-in";
import DeliveryPhoneField from "./delivery-phone-field";
import { hostedUrl, paymentRequest, paymentStorageKey, referencePattern, guestPaymentCartKey, PaymentRequestError, expiredPaymentCheck } from "@/lib/checkout/payments/payment";
import { orderAttemptKey, resetOrderAttempt, storedOrderAttempt, rotateRejectedOrderAttempt, submitOrder, OrderError, type OrderReceipt } from "@/lib/checkout/orders/order";
import { addressDetails, changeAddress, initialDetails, loadCustomer, type CheckoutHandoff, type CustomerDetails } from "@/lib/checkout/shipping/addresses";

const steps=[{title:"Delivery details",icon:MapPin},{title:"Delivery options",icon:Truck},{title:"Review your order",icon:CreditCard}];
type QuoteState={raw:string;revision:number;lines:CartQuote[];error:boolean};
type RatesState={revision:number;state:string;methods:ShippingMethod[];error:boolean};
function Loading(){return <div className="nmco-layout" aria-busy="true" aria-label="Loading checkout"><section className="nmco-panel nmco-skeleton"><div className="nmc-skeleton"/><div className="nmc-skeleton"/><div className="nmc-skeleton"/><div className="nmc-skeleton"/></section><aside className="nmco-panel nmco-skeleton"><div className="nmc-skeleton"/><div className="nmc-skeleton"/><div className="nmc-skeleton"/></aside></div>;}
function Notice({children}:{children:ReactNode}){return <div className="nmco-notice" role="status"><AlertCircle size={19}/><div>{children}</div></div>;}
function CheckoutForm({lines,account,handoff,onSignedIn}:{lines:CartQuote[];account:CustomerDetails|null;handoff:CheckoutHandoff|null;onSignedIn:(handoff:CheckoutHandoff|null)=>void}){
  const customer=Boolean(account);
  const [rejectedCheckout,setRejectedCheckout]=useState<{key:string;code:"STOCK_UNAVAILABLE"|"CART_CHANGED"}|null>(null);
  const [signIn,setSignIn]=useState(false);
  const [save,setSave]=useState(false);
  const [label,setLabel]=useState("Home");
  const [saving,setSaving]=useState(false);
  const [checking,setChecking]=useState(false);
  const [preparedOrder,setPreparedOrder]=useState<{key:string;receipt:OrderReceipt}|null>(null);
  const receipt=preparedOrder?.receipt??null;
  const [keyUsed,setKeyUsed]=useState(false);
  const [paymentStarted,setPaymentStarted]=useState(false);
  const [checkReference,setCheckReference]=useState<string|null>(null);
  const [expiredCheckout,setExpiredCheckout]=useState<{key:string;reference:string|null}|null>(null);
  const [verificationMessage,setVerificationMessage]=useState("");
  const [restartAllowed,setRestartAllowed]=useState(false);
  const preparedGuestCart=useRef<string|null>(null);
  const scope=account?.userId??"guest";
  function clearCheckoutView(){
    setPreparedOrder(null);setKeyUsed(false);setPaymentStarted(false);setCheckReference(null);
    setRejectedCheckout(null);setExpiredCheckout(null);setRestartAllowed(false);
    setVerificationMessage("");setError("");
    preparedGuestCart.current=null;
    setSelectedId("");setRates(null);setRatesRevision(v=>v+1);go(0);
  }
  function startNewOrder(){
    if(savingRef.current)return;
    try{resetOrderAttempt(scope,sessionStorage);clearCheckoutView();}
    catch{setError("We couldn’t start a new order. Please try again.");}
  }
  function leaveRejectedCheckout(key:string,path:"/cart"|"/products"){
    // Rotate before leaving so the next checkout cannot reuse the rejected key.
    // A different, newer key is deliberately preserved.
    rotateRejectedOrderAttempt(scope,key,sessionStorage,()=>crypto.randomUUID());
    clearCheckoutView();
    // Cache Components can preserve the old checkout Form's React state.
    // A single document navigation ensures a new checkout view on return.
    window.location.replace(path);
  }
  function leaveStockRejection(path:"/cart"|"/products"){
    if(savingRef.current||!rejectedCheckout)return;
    try{leaveRejectedCheckout(rejectedCheckout.key,path);}
    catch{setError("We couldn’t return to your cart. Please try again.");}
  }
  function rememberPayment(reference:string,key:string){
    sessionStorage.setItem(paymentStorageKey(reference),key);
    const guestCartId=account?null:preparedGuestCart.current;
    if(guestCartId&&!sessionStorage.getItem(guestPaymentCartKey(reference)))sessionStorage.setItem(guestPaymentCartKey(reference),guestCartId);
  }
  async function startPayment(){
    if(savingRef.current||!preparedOrder||rejectedCheckout||expiredCheckout)return;
    savingRef.current=true;setChecking(true);setPaymentStarted(true);setError("");
    const {key,receipt:readyOrder}=preparedOrder;
    try{
      // Never combine an old order number with a newly generated key.
      // If the session has moved on, discard only this stale view.
      if(storedOrderAttempt(scope,sessionStorage)!==key){
        clearCheckoutView();
        window.location.replace("/cart");
        return;
      }
      const result=await paymentRequest("start",{key,orderNumber:readyOrder.orderNumber,userId:account?.userId??null}) as {reference?:unknown;url?:unknown}|null;
      if(!result||typeof result.reference!=="string"||!referencePattern.test(result.reference)||!hostedUrl(result.url))throw new Error("We couldn’t confirm your payment link. Please try again.");
      rememberPayment(result.reference,key);
      window.location.assign(result.url);
    }catch(error){
      if(error instanceof PaymentRequestError&&(error.code==="STOCK_UNAVAILABLE"||error.code==="CART_CHANGED"))setRejectedCheckout({key,code:error.code});
      else if(error instanceof PaymentRequestError&&(error.code==="RESERVATION_EXPIRED"||error.code==="PAYMENT_CHECK_REQUIRED")){
        // Preserve the owner-scoped callback mapping even if initialization was interrupted.
        // If storage is unavailable, do not offer a misleading link or restart.
        if(error.reference){
          try{rememberPayment(error.reference,key);setCheckReference(error.reference);}
          catch{setError("We couldn’t save your payment reference in this browser. Please enable browser storage and try again using this order.");return;}
        }
        if(error.code==="RESERVATION_EXPIRED"){setExpiredCheckout({key,reference:error.reference});setRestartAllowed(false);setVerificationMessage("");}
        else setError(error.message);
      }
      else setError(error instanceof Error?error.message:"We couldn’t start your payment. Please try again using this order.");
    }
    finally{savingRef.current=false;setChecking(false);}
  }
  async function checkExpiredPayment(restart=false){
    if(savingRef.current||!expiredCheckout||(restart&&!restartAllowed))return;
    const {key,reference}=expiredCheckout;
    setRestartAllowed(false);
    if(!reference){setVerificationMessage("We could not find your payment reference. Please contact support before starting another payment.");return;}
    savingRef.current=true;setChecking(true);setVerificationMessage("");
    try{
      const result=expiredPaymentCheck(await paymentRequest("verify",{key,reference,recovery:true}));
      if(result.state==="failed"&&result.restartAllowed){
        if(restart){
          // Keep the old payment reference mapping for callbacks, and never
          // remove another account's key or a newer checkout attempt.
          leaveRejectedCheckout(key,"/cart");
          return;
        }
        setRestartAllowed(true);
        setVerificationMessage("Your test payment was not completed. Close the old Paystack payment page before starting a new checkout.");
      }else if(result.state==="success"){
        setVerificationMessage(result.orderFinalized?"Your payment was successful and your order is confirmed. Open your payment details to view your receipt.":"Your payment was received. Please contact support to confirm your order.");
      }else if(result.state==="failed"){
        setVerificationMessage("Your payment was not successful, but we could not confirm that this checkout can be restarted. Please check again or contact support.");
      }else{
        setVerificationMessage("Your payment has not been confirmed. Please check again before starting another payment.");
      }
    }catch{
      setVerificationMessage("We could not check your payment or return to your cart right now. Please try again.");
    }finally{savingRef.current=false;setChecking(false);}
  }
  async function prepareOrder(){
    if(savingRef.current||receipt||keyUsed||!selected)return;
    const message=deliveryError(details);if(message){setError(message);return;}
    savingRef.current=true;setChecking(true);setError("");
    try{preparedGuestCart.current=account?null:await captureGuestCheckoutCart(lines);const key=orderAttemptKey(scope,sessionStorage,()=>crypto.randomUUID());const result=await submitOrder(account?.userId??null,key,details,selected,lines);setPreparedOrder({key,receipt:result});}
    catch(error){if(error instanceof OrderError){if(error.code==="KEY_USED")setKeyUsed(true);if(error.code==="DELIVERY_CHANGED"){go(1);}setError(error.message);}else setError("We couldn’t confirm your order. Please try again before starting another order.");}
    finally{savingRef.current=false;setChecking(false);}
  }
  const savingRef=useRef(false);
  const [addresses,setAddresses]=useState(account?.addresses??[]);
  const [addressId,setAddressId]=useState(()=>account&&!(handoff?.userId===account.userId&&handoff.details.email.trim().toLowerCase()===account.email.toLowerCase())?account.addresses.find(a=>a.is_default)?.id??"":"");
  const [step,setStep]=useState(0);
  const [details,setDetails]=useState<DeliveryDetails>(()=>initialDetails(account,handoff));
  const [error,setError]=useState("");
  const [selectedId,setSelectedId]=useState("");
  const [ratesRevision,setRatesRevision]=useState(0);
  const [rates,setRates]=useState<RatesState|null>(null);
  const rateResult=rates?.revision===ratesRevision&&rates.state===details.state?rates:null;
  const showRates=step>0;
  useEffect(()=>{
    if(!showRates||!details.state)return;
    const controller=new AbortController();
    loadDeliveryOptions(details.state,controller.signal).then(methods=>{if(!controller.signal.aborted)setRates({revision:ratesRevision,state:details.state,methods,error:false});}).catch(()=>{if(!controller.signal.aborted)setRates({revision:ratesRevision,state:details.state,methods:[],error:true});});
    return ()=>controller.abort();
  },[ratesRevision,details.state,showRates]);
  const methods=rateResult?.methods??[];
  const selected=methods.find(method=>method.id===selectedId);
  const subtotal=lines.reduce((sum,line)=>sum+(line.price??0)*line.quantity,0);
  const count=lines.reduce((sum,line)=>sum+line.quantity,0);
  function update(key:keyof DeliveryDetails,value:string){setDetails(prev=>({...prev,[key]:value}));setError("");if(key!=="email")setAddressId("");if(key==="state")setSelectedId("");}
  function pickAddress(id:string){setAddressId(id);setSave(false);setSelectedId("");setError("");const address=addresses.find(a=>a.id===id);setDetails(address?addressDetails(address,details.email):{...blankDelivery,email:details.email,name:account?.name??"",phone:normalizeNigerianDeliveryPhone(account?.phone??"")});}
  function go(next:number){setError("");if(next===1){setSelectedId("");setRatesRevision(v=>v+1);}setStep(next);}
  async function advance(event:FormEvent<HTMLFormElement>){event.preventDefault();if(savingRef.current)return;const message=deliveryError(details);if(message){setError(message);return;}if(step===0){if(account&&save&&!addressId){if(!label.trim()){setError("Enter a name for this address.");return;}savingRef.current=true;setSaving(true);try{await changeAddress(account.userId,{kind:"add",label,details});setSave(false);const fresh=await loadCustomer(account.userId);setAddresses(fresh.addresses);const match=fresh.addresses.find(a=>a.label===label.trim()&&a.address_line1===details.address1.trim()&&a.recipient_name===details.name.trim()&&a.phone===details.phone.trim()&&a.city===details.city.trim()&&a.state===details.state&& (a.address_line2??"")===details.address2.trim()&&(a.postal_code??"")===details.postal.trim());setAddressId(match?.id??"");}catch{setError("We couldn’t save or reload your address. You can continue without saving, or try again.");return;}finally{savingRef.current=false;setSaving(false);}}go(1);return;}if(step===1){
    if(!selected){setError("Please choose a delivery option.");return;}
    savingRef.current=true;setChecking(true);setError("");
    try{
      const fresh=await loadDeliveryOptions(details.state);
      setRates({revision:ratesRevision,state:details.state,methods:fresh,error:false});
      if(!sameDeliveryOption(selected,fresh.find(method=>method.id===selected.id))){setSelectedId("");setError("Your delivery option has changed. Please choose again.");return;}
      go(2);
    }catch{
      setRates({revision:ratesRevision,state:details.state,methods:[],error:true});
      setSelectedId("");setError("We couldn’t confirm your delivery fee. Please try again.");
    }finally{savingRef.current=false;setChecking(false);}
  }}
  function field(key:keyof DeliveryDetails,label:string,autoComplete:string,maxLength:number,type="text",required=true,placeholder=""){return <label className="nmco-field" htmlFor={`nmco-${key}`}><span>{label}{required&&<b aria-hidden="true"> *</b>}</span><input id={`nmco-${key}`} name={key} type={type} autoComplete={autoComplete} maxLength={maxLength} required={required} value={details[key]} onChange={event=>update(key,event.target.value)} placeholder={placeholder}/></label>;}
  if(receipt&&expiredCheckout)return <section className="nmco-panel nmco-empty" aria-live="polite"><AlertCircle size={38} className="nmco-stock-warning-icon" aria-hidden="true"/><h2>Your reservation has expired</h2><p>The time reserved for your items has ended. Check your payment status before starting another order.</p><div className="nmco-review"><div><h3>Order number</h3><p className="break-all">{receipt.orderNumber}</p><h3>Order total</h3><p>{money(receipt.totalKobo)}</p></div></div>{verificationMessage&&<Notice>{verificationMessage}</Notice>}<div className="nmco-actions"><button type="button" className="nm-button nm-primary" disabled={checking} onClick={()=>void checkExpiredPayment()}>{checking?"Checking payment...":"Check payment status"}<RefreshCw size={16}/></button>{checkReference&&<Link href={`/checkout/payment?reference=${checkReference}`} className="nm-button nmco-secondary">View payment details</Link>}{restartAllowed&&<button type="button" className="nm-button nm-primary" disabled={checking} onClick={()=>void checkExpiredPayment(true)}>Start a new checkout <ArrowRight size={16}/></button>}<Link href="/account" className="nm-button nmco-secondary">My account</Link></div></section>;
  if(receipt&&rejectedCheckout)return <section className="nmco-panel nmco-empty" aria-live="polite"><Package size={38} className="nmco-stock-warning-icon" aria-hidden="true"/><h2>Your cart needs an update</h2><p>{rejectedCheckout.code==="STOCK_UNAVAILABLE"?"Some items are no longer available in the quantity you selected.":"Your cart, prices or stock availability have changed."} Please update your cart to continue. No payment has been collected for this order.</p><div className="nmco-actions"><button type="button" className="nm-button nm-primary" onClick={()=>leaveStockRejection("/cart")}>Update your cart <ArrowRight size={16}/></button><button type="button" className="nm-button nmco-secondary" onClick={()=>leaveStockRejection("/products")}>Continue shopping</button></div>{error&&<p className="nmco-error" role="alert">{error}</p>}</section>;
  if(receipt)return <section className="nmco-panel nmco-empty" aria-live="polite"><Check size={38}/><h2>{checkReference?"Check your existing payment":"Your order has been created"}</h2><p>{checkReference?"We need to check the payment already linked to this order. Please do not start a new payment until its status is clear.":"Your order is ready for a test payment. No real money will be charged. Your items will be held for 15 minutes when you start payment."}</p><div className="nmco-review"><div><h3>Order number</h3><p className="break-all">{receipt.orderNumber}</p><h3>Order total</h3><p>{money(receipt.totalKobo)}</p></div></div><div className="nmco-actions"><Link className="nm-button nmco-secondary" href="/products">Continue shopping</Link><button type="button" className={`nm-button ${checkReference?"nmco-secondary":"nm-primary"}`} disabled={checking} onClick={()=>void startPayment()}>{checking?"Opening payment…":paymentStarted?"Try payment link again":"Pay now"}<Lock size={16}/></button>{checkReference&&<Link href={`/checkout/payment?reference=${checkReference}`} className="nm-button nm-primary">Check payment status</Link>}{!paymentStarted&&<button type="button" className="nm-button nmco-secondary" onClick={startNewOrder}>Start a new order</button>}</div>{error&&<p className="nmco-error" role="alert">{error}</p>}</section>;
  return <>
    <ol className="nmco-steps" aria-label="Checkout progress">{steps.map(({title,icon:Icon},index)=><li key={title} className={index===step?"nmco-step nmco-step-active":index<step?"nmco-step nmco-step-done":"nmco-step"} aria-current={index===step?"step":undefined}><button type="button" disabled={index>=step||saving||checking} onClick={()=>go(index)}><span className="nmco-step-icon">{index<step?<Check size={19}/>:<Icon size={19}/>}</span><span><small>STEP {index+1}</small><strong>{title}</strong></span></button></li>)}</ol>
    <div className="nmco-layout"><section className="nmco-panel" aria-label={steps[step].title}>
      <div className="nmco-panel-head"><span className="nmco-kicker">STEP {step+1} OF 3</span><h2>{steps[step].title}</h2><p>{step===0?"Tell us where to deliver your order.":step===1?"Choose how you would like your order delivered.":"Make sure your details and total are correct."}</p></div>
      {step===0&&!customer&&signIn&&<CheckoutSignIn details={details} onSignedIn={onSignedIn} onCancel={()=>setSignIn(false)}/>}
      <form onSubmit={advance}><fieldset disabled={saving||checking||signIn} className="nmaddr-checkout-fields">
        {step===0&&<><div className="nmco-mode"><ShieldCheck size={20}/><div><strong>{customer?"You’re signed in":"Continue without an account"}</strong><p>{customer?"Enter the address where you would like to receive your order.":"You can continue without creating an account. Already have one?"}</p></div>{!customer&&<button className="nmco-text-button" type="button" onClick={()=>setSignIn(true)}>Sign in</button>}</div>{account&&addresses.length>0&&<div className="nmaddr-picker rounded-xl border border-border p-3 mt-3"><label className="nmco-field"><span>Saved delivery addresses</span><select value={addressId} onChange={event=>pickAddress(event.target.value)}><option value="">Use a different address</option>{addresses.map(address=><option key={address.id} value={address.id}>{address.label}{address.is_default?" (Default)":""} — {address.address_line1}, {address.city}</option>)}</select></label><Link href="/account#delivery-addresses" className="nmco-text-button">Manage saved addresses</Link></div>}<h3 className="nmco-section-title">Contact details</h3><div className="nmco-fields">{field("email","Email address","email",254,"email",true,"you@example.com")}<DeliveryPhoneField id="nmco-phone" value={details.phone} onChange={value=>update("phone",value)} /></div><h3 className="nmco-section-title">Delivery address</h3><div className="nmco-fields"><div className="nmco-full">{field("name","Full name","name",120,"text",true,"Name of the person receiving the order")}</div><div className="nmco-full">{field("address1","Street address","address-line1",250,"text",true,"House number and street")}</div><div className="nmco-full">{field("address2","Apartment or landmark (optional)","address-line2",250,"text",false,"Apartment or nearby landmark")}</div>{field("city","City / town","address-level2",100)}<label className="nmco-field" htmlFor="nmco-state"><span>State <b aria-hidden="true">*</b></span><select id="nmco-state" name="state" required autoComplete="address-level1" value={details.state} onChange={event=>update("state",event.target.value)}><option value="">Choose your state</option>{NIGERIAN_STATES.map(state=><option key={state} value={state}>{state}</option>)}</select></label>{field("postal","Postal code (optional)","postal-code",20,"text",false)}<label className="nmco-field"><span>Country</span><input value="Nigeria" readOnly autoComplete="country-name"/></label></div>{account&&!addressId&&<div className="nmaddr-save rounded-xl border border-border p-3 mt-3"><label className="nmaddr-check"><input type="checkbox" checked={save} onChange={e=>setSave(e.target.checked)}/><span>Save this address to my account for next time</span></label>{save&&<label className="nmco-field mt-2"><span>Address name</span><input maxLength={50} value={label} onChange={e=>setLabel(e.target.value)} placeholder="Home or Office"/></label>}</div>}</>}
        {step===1&&<><div className="nmco-address"><MapPin size={21}/><div><strong>{details.name}</strong><p>{[details.address1,details.address2,details.city,details.state,"Nigeria"].filter(Boolean).join(", ")}</p><p>{details.phone}</p></div><button type="button" onClick={()=>go(0)}>Edit</button></div><fieldset className="nmco-rates"><legend>Delivery options for {details.state}</legend>{!rateResult?<p role="status" className="nmco-muted">Loading delivery options…</p>:rateResult.error?<Notice>We couldn’t load delivery options. Please try again. <button className="nmco-text-button" type="button" onClick={()=>setRatesRevision(v=>v+1)}>Try again</button></Notice>:!methods.length?<Notice>We don’t have a delivery option for {details.state} right now. Try a different delivery address or go back to your cart. <button className="nmco-text-button" type="button" onClick={()=>setRatesRevision(v=>v+1)}>Check again</button></Notice>:methods.map(method=><label className={`nmco-rate${selectedId===method.id?" nmco-rate-selected":""}`} key={method.id}><input type="radio" name="delivery-method" value={method.id} checked={selectedId===method.id} onChange={()=>{setSelectedId(method.id);setError("");}}/><span className="nmco-rate-icon"><Truck size={21}/></span><span className="nmco-rate-copy"><strong>{method.name}</strong><small>{deliveryEstimate(method)}</small>{method.description&&<small>{method.description}</small>}</span><strong>{method.fee_kobo===0?"Free":money(method.fee_kobo)}</strong></label>)}</fieldset></>}
        {step===2&&<><div className="nmco-review"><div><h3>Contact and delivery details</h3><p>{details.email}</p><p>{details.name} · {details.phone}</p><p>{[details.address1,details.address2,details.city,details.state,details.postal,"Nigeria"].filter(Boolean).join(", ")}</p></div><button type="button" onClick={()=>go(0)}>Edit</button></div><div className="nmco-review"><div><h3>Delivery option</h3><p>{selected?.name??"No delivery option selected"}</p><p>{selected?(selected.fee_kobo===0?"Free delivery":money(selected.fee_kobo)):"Not yet available"}</p>{selected&&<p>{deliveryEstimate(selected)}</p>}</div><button type="button" onClick={()=>go(1)}>Edit</button></div><div className="nmco-payment"><CreditCard size={26}/><div><h3>Payment</h3><p>Pay securely with Paystack (test mode).</p></div><Lock size={18}/></div><Notice>This is a test checkout. No real money will be charged. Your items are not reserved yet.</Notice></>}
        {error&&<p className="nmco-error" role="alert">{error}</p>}{keyUsed&&<button type="button" className="nmco-text-button" onClick={startNewOrder}>Start a new order</button>}
        <div className="nmco-actions">{step>0?<button className="nm-button nmco-secondary" type="button" onClick={()=>go(step-1)}><ArrowLeft size={16}/> Back</button>:<Link href="/cart" className="nm-button nmco-secondary"><ArrowLeft size={16}/> Back to cart</Link>}{step<2?<button className="nm-button nm-primary" type="submit" disabled={saving||checking||(step===1&&!selected)}>{checking?"Checking delivery fee…":saving?"Saving address…":step===0?"Continue to delivery":"Review your order"}<ArrowRight size={17}/></button>:<button className="nm-button nm-primary" type="button" disabled={checking||!selected||keyUsed} onClick={()=>void prepareOrder()}>{checking?"Creating your order…":"Create order"}<ArrowRight size={17}/></button>}</div>
      </fieldset></form>
    </section><aside className="nmco-panel nmco-summary" aria-label="Order summary"><div className="nmco-summary-head"><div><span className="nmco-kicker">YOUR ORDER</span><h2>Order summary</h2></div><span className="nmco-count">{count} {count===1?"item":"items"}</span></div><div className="nmco-items">{lines.map(line=><article className="nmco-item" key={cartKey(line)}><div className="nmco-photo relative h-16 w-16 shrink-0 overflow-hidden"><CatalogueImage src={line.image} alt={line.name??"Product"} sizes="64px"/></div><div className="nmco-item-copy"><strong>{line.name}</strong>{Object.keys(line.options).length>0&&<small>{Object.values(line.options).join(" / ")}</small>}<small>Quantity: {line.quantity}</small></div><strong>{money((line.price??0)*line.quantity)}</strong></article>)}</div><div className="nmco-totals"><div><span>Subtotal</span><strong>{money(subtotal)}</strong></div><div><span>Delivery</span><strong>{selected?(selected.fee_kobo===0?"Free":money(selected.fee_kobo)):"Choose a delivery option"}</strong></div><div className="nmco-total"><span>{selected?"Order total":"Items total"}</span><strong>{money(subtotal+(selected?.fee_kobo??0))}</strong></div></div><p className="nmco-muted">We’ll check prices and availability again before you place your order.</p><Link className="nmco-text-button" href="/cart">Edit your cart</Link><div className="nmco-trust"><ShieldCheck size={20}/><span>All prices in Nigerian naira</span></div></aside></div>
  </>;
}
function CustomerForm({userId,lines,handoff,onSignedIn}:{userId:string;lines:CartQuote[];handoff:CheckoutHandoff|null;onSignedIn:(handoff:CheckoutHandoff|null)=>void}){
  const [revision,setRevision]=useState(0);
  const [result,setResult]=useState<{revision:number;account:CustomerDetails|null}|null>(null);
  useEffect(()=>{const controller=new AbortController();loadCustomer(userId,controller.signal).then(account=>{if(!controller.signal.aborted)setResult({revision,account});}).catch(()=>{if(!controller.signal.aborted)setResult({revision,account:null});});return()=>controller.abort();},[userId,revision]);
  if(!result||result.revision!==revision)return <Loading/>;
  if(!result.account)return <section className="nmco-panel nmco-empty"><AlertCircle size={36}/><h2>We couldn’t load your saved details</h2><p>Please try again.</p><button className="nm-button nm-primary" type="button" onClick={()=>setRevision(v=>v+1)}>Try again</button></section>;
  return <CheckoutForm lines={lines} account={result.account} handoff={handoff} onSignedIn={onSignedIn}/>;
}
export default function CheckoutContent(){
  const [handoff,setHandoff]=useState<CheckoutHandoff|null>(null);
  useEffect(()=>{const clear=()=>setHandoff(null);const storage=(event:StorageEvent)=>{if(event.key===null||event.key==="novamart-auth-revision"||event.key?.startsWith("sb-"))clear();};window.addEventListener("novamart-auth-changed",clear);window.addEventListener("storage",storage);return()=>{window.removeEventListener("novamart-auth-changed",clear);window.removeEventListener("storage",storage);};},[]);
  useEffect(()=>{if(!handoff)return;const timer=window.setTimeout(()=>setHandoff(null),300000);return()=>window.clearTimeout(timer);},[handoff]);
  function signedIn(value:CheckoutHandoff|null){window.dispatchEvent(new Event("novamart-auth-changed"));setHandoff(value);refreshShopping();}
  const shopping=useShoppingSnapshot();const raw=shopping.raw;const items=useMemo(()=>parseCart(raw),[raw]);
  const [revision,setRevision]=useState(0);const [quote,setQuote]=useState<QuoteState|null>(null);
  const ready=shopping.status==="guest"||shopping.status==="customer";
  useEffect(()=>{if(!ready||!items.length)return;const controller=new AbortController();quoteCart(items,controller.signal).then(lines=>{if(!controller.signal.aborted)setQuote({raw,revision,lines,error:false});}).catch(()=>{if(!controller.signal.aborted)setQuote({raw,revision,lines:[],error:true});});return()=>controller.abort();},[ready,raw,items,revision]);
  const current=quote?.raw===raw&&quote.revision===revision?quote:null;
  const valid=current&&!current.error&&current.lines.length===items.length&&items.every(item=>current.lines.some(line=>cartKey(line)===cartKey(item)&&line.quantity===item.quantity&&line.available&&Number.isSafeInteger(line.price)&&(line.price??0)>0));
  return <><nav className="nmc-breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={14}/><Link href="/cart">Cart</Link><ChevronRight size={14}/><span aria-current="page">Checkout</span></nav><header className="nmco-heading"><div><span className="nmco-kicker">THE FINAL DETAILS</span><h1>Checkout</h1><p>Enter your delivery details and review your order.</p></div><span className="nmco-heading-tag"><Lock size={16}/> Secure checkout</span></header>{shopping.status==="loading"?<Loading/>:shopping.status==="unavailable"?<section className="nmco-panel nmco-empty"><AlertCircle size={36}/><h2>We couldn’t load your cart</h2><p>Check your internet connection and try again.</p><button className="nm-button nm-primary" type="button" onClick={refreshShopping}>Try again <RefreshCw size={16}/></button></section>:!items.length?<section className="nmco-panel nmco-empty"><ShoppingBag size={38}/><h2>Your cart is empty</h2><p>Add items to your cart to continue.</p><Link className="nm-button nm-primary" href="/products">Continue shopping <ArrowRight size={17}/></Link></section>:!current?<Loading/>:!valid?<section className="nmco-panel nmco-empty"><Package size={38}/><h2>{current.error?"We couldn’t check your cart":"Some items may be unavailable"}</h2><p>Check the prices and availability of items in your cart before continuing.</p><div className="nmco-actions"><Link href="/cart" className="nm-button nmco-secondary">Back to cart</Link><button className="nm-button nm-primary" type="button" onClick={()=>{refreshShopping();setRevision(v=>v+1);}}>Check again <RefreshCw size={16}/></button></div></section>:shopping.status==="customer"&&shopping.userId?<CustomerForm key={shopping.userId} userId={shopping.userId} lines={current.lines} handoff={handoff} onSignedIn={signedIn}/>:<CheckoutForm key="guest" lines={current.lines} account={null} handoff={null} onSignedIn={signedIn}/>}</>;
}
