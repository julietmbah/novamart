"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Heart, LoaderCircle } from "lucide-react";
import { changeWishlist, useShoppingSnapshot } from "@/lib/cart/store";
import { notify } from "@/components/ui/toast";
export default function WishlistButton({productId,name,compact=false}:{productId:string;name:string;compact?:boolean}){
  const shopping=useShoppingSnapshot();const router=useRouter();const [pending,setPending]=useState(false);const busy=useRef(false);
  const saved=shopping.wishlist.includes(productId);
  async function toggle(){
    if(busy.current)return;
    if(shopping.status==="guest"){router.push("/login");return;}
    busy.current=true;setPending(true);
    try{await changeWishlist(productId,!saved);notify("success",saved?"Removed from your wishlist.":"Saved to your wishlist.");}
    catch(error){notify("error",error instanceof Error?error.message:"Unable to update wishlist.");}
    finally{busy.current=false;setPending(false);}
  }
  const label=shopping.status==="guest"?`Sign in to save ${name}`:saved?`Remove ${name} from wishlist`:`Save ${name} to wishlist`;
  return <button type="button" className={`nmw-save${compact?" nmw-save-icon":""}${saved?" nmw-saved":""}`} aria-label={compact ? label : `${saved ? "Saved to wishlist" : "Save to wishlist"} — ${name}${shopping.status === "guest" ? " (sign in required)" : ""}`} title={label} aria-pressed={saved} aria-busy={pending} disabled={pending||shopping.status==="loading"} onClick={()=>void toggle()}>{pending?<LoaderCircle size={19} className="nmb-spin"/>:<Heart size={19} fill={saved?"currentColor":"none"}/>} {!compact&&(saved?"Saved to wishlist":"Save to wishlist")}</button>;
}
