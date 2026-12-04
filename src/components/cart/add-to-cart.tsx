"use client";
import { useRef, useState } from "react";
import { LoaderCircle, ShoppingCart, Minus, Plus } from "lucide-react";
import { addCartItem } from "@/lib/cart/store";
import { notify } from "@/components/ui/toast";
export default function AddToCart({productId,variantId,stock,ready,compact=false}: {productId:string;variantId:string|null;stock:number;ready:boolean;compact?:boolean}) {
  const [quantity,setQuantity]=useState(1);
  const [pending,setPending]=useState(false);
  const busy=useRef(false);
  const max=Math.min(99,stock);
  const count=Math.min(quantity,Math.max(1,max));
  async function add() {
    if (busy.current || !ready || stock<1) return;
    busy.current=true;setPending(true);
    try { await addCartItem({productId,variantId,quantity:count}); notify("success",count===1 ? "Item added to your shopping bag." : `${count} items added to your shopping bag.`,true); }
    catch(error) { notify("error",error instanceof Error?error.message:"Unable to add item. Try again."); }
    finally {busy.current=false;setPending(false);}
  }
  return <div className={`nmb-add${compact ? " nmb-add-compact" : ""}`}>
    {!compact && <div className="nmb-quantity-row"><span>Quantity</span><div className="nmb-stepper" role="group" aria-label="Quantity"><button type="button" aria-label="Decrease quantity" disabled={pending||count<=1||!ready} onClick={()=>setQuantity(count-1)}><Minus size={17}/></button><span aria-live="polite">{count}</span><button type="button" aria-label="Increase quantity" disabled={pending||count>=max||!ready} onClick={()=>setQuantity(count+1)}><Plus size={17}/></button></div></div>}
    <button type="button" className="nm-button nm-primary nmb-add-button" aria-busy={pending} disabled={pending||!ready||stock<1} onClick={add}>{pending?<LoaderCircle className="nmb-spin" size={17}/>:<ShoppingCart size={17}/>} {pending?"Adding…":!ready?"Select options":stock<1?"Out of stock":"Add to cart"}</button>
  </div>;
}
