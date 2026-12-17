import type { Metadata } from "next";
import { Suspense } from "react";
import Navbar from "@/components/navbar";
import CatalogueFooter from "@/components/catalogue/catalogue-footer";
import CheckoutContent from "@/components/checkout/checkout-content";
export const metadata:Metadata={title:"Checkout",robots:{index:false,follow:false}};
export default function CheckoutPage(){return <><Suspense fallback={null}><Navbar/></Suspense><main id="main-content" className="nm-shell nmc-shop nmco-page"><CheckoutContent/></main><CatalogueFooter/></>;}
