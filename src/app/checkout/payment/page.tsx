import type { Metadata } from 'next';
import { Suspense } from 'react';
import Navbar from '@/components/shared/navbar';
import CatalogueFooter from '@/components/catalogue/catalogue-footer';
import PaymentReturn from '@/components/checkout/payment-return';
export const metadata:Metadata={title:'Order confirmation',robots:{index:false,follow:false}};
export default function PaymentPage(){return <><Suspense fallback={null}><Navbar/></Suspense><main id="main-content" tabIndex={-1} className="nm-shell nmc-shop nmco-page"><Suspense fallback={<section className="nmco-panel nmco-empty" aria-busy="true">Checking your payment…</section>}><PaymentReturn/></Suspense></main><CatalogueFooter/></>;}
