import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import AdminBrand from "@/components/admin/layout/admin-brand";
import ThemeToggle from "@/components/shared/theme-toggle";

export const metadata: Metadata = { title: "Access denied", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <main className="nmad-denied">
      <header><AdminBrand href="/admin/login" /><ThemeToggle /></header>
      <section className="nmad-denied-card">
        <span className="nmad-placeholder-icon"><LockKeyhole size={32} aria-hidden="true" /></span>
        <h1>Access denied</h1>
        <p>Your session may have expired, or your account may not have access to this page. Sign in again with your administrator account. If you still cannot access the page, contact your store administrator.</p>
        <Link href="/admin/login" className="nmad-primary-btn">Administrator sign in</Link>
        <Link href="/" className="nmad-text-btn"><ArrowLeft size={16} aria-hidden="true" /> Return to storefront</Link>
      </section>
    </main>
  );
}
