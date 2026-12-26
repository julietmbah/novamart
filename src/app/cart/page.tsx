import { Suspense } from "react";
import type { Metadata } from "next";
import Navbar from "@/components/shared/navbar";
import CatalogueFooter from "@/components/catalogue/catalogue-footer";
import CartContent from "@/components/cart/cart-content";
export const metadata:Metadata={title:"Shopping cart"};
export default function CartPage(){return <><Suspense fallback={null}><Navbar/></Suspense><main id="main-content" tabIndex={-1} className="nm-shell nmc-shop nmb-page"><CartContent/></main><CatalogueFooter/></>;}
