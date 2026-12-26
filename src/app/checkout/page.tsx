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
  const browseOnly = process.env.NOVAMART_PUBLIC_RELEASE_APPROVED === "true";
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
        ) : <CheckoutContent />}
      </main>
      <CatalogueFooter />
    </>
  );
}
