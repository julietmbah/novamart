"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingCart } from "lucide-react";
import { parseCart, useCartSnapshot } from "@/lib/cart/store";
export default function CartLink() {
  const pathname = usePathname();
  const count = parseCart(useCartSnapshot()).reduce((sum,row)=>sum+row.quantity,0);
  return <Link href="/cart" className="nm-icon-button nmb-cart-link" aria-current={pathname === "/cart" ? "page" : undefined} aria-label={`Shopping cart, ${count} ${count === 1 ? "item" : "items"}`}><ShoppingCart size={20} aria-hidden="true"/>{count>0 && <span className="nmb-count" aria-hidden="true">{count>99?"99+":count}</span>}</Link>;
}
