import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import Navbar from "@/components/shared/navbar";
import CatalogueFooter from "@/components/catalogue/catalogue-footer";
import CheckoutContent from "@/components/checkout/checkout-content";

export const metadata: Metadata = {
  title: "Checkout",
  robots: { index: false, follow: false },
};

export default function CheckoutPage() {
  const hosted = process.env.VERCEL === "1" || process.env.NOVAMART_PUBLIC_RELEASE_APPROVED === "true";
  const checkoutApproved = process.env.NOVAMART_HOSTED_TEST_CHECKOUT === "true" &&
    process.env.NOVAMART_ENABLE_ORDER_PREPARATION === "true" &&
    process.env.NOVAMART_ENABLE_TEST_PAYMENTS === "true" &&
    process.env.NOVAMART_ENABLE_TEST_INVENTORY === "true";
  const browseOnly = hosted && !checkoutApproved;
  return (
    <>
      <Suspense fallback={null}><Navbar /></Suspense>
      <main id="main-content" tabIndex={-1} className="nm-shell nmc-shop nmco-page">
        {browseOnly ? (
          <section className="nmco-panel nmco-empty">
            <h1>Checkout is not available yet</h1>
            <p>You can explore the catalogue and save items to your cart. Orders and payments are disabled during this release.</p>
            <Link href="/cart" className="nm-button nm-primary">Return to your cart</Link>
            <Link href="/products" className="nm-button">Continue shopping</Link>
          </section>
        ) : <>
          <div className="nmco-notice" role="status">
            <div><strong>Test payment environment</strong><p>No real money will be charged and orders will not be shipped. Use fictional delivery details and Paystack test payment details only.</p></div>
          </div>
          <CheckoutContent />
        </>}
      </main>
      <CatalogueFooter />
    </>
  );
}
