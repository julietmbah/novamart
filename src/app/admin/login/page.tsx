import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, LockKeyhole, ShieldCheck } from "lucide-react";
import AdminBrand from "@/components/admin/admin-brand";
import AuthProductImage from "@/components/auth/auth-product-image";
import ThemeToggle from "@/components/theme-toggle";
import AdminLoginForm from "./form";

export const metadata: Metadata = { title: "Administrator sign in", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <main className="nmad-login">
      <aside className="nmad-login-visual">
        <AdminBrand href="/admin/login" />
        <div className="nmad-login-hero">
          <p className="nmad-login-eyebrow"><ShieldCheck size={18} aria-hidden="true" /> Administrator portal</p>
          <h2>Better operations.<br /> A stronger store.</h2>
          <p>Manage the NovaMart catalogue, orders and customer experience in your administration workspace.</p>
          <div className="nmad-login-photo"><AuthProductImage name="workspace" wide /></div>
        </div>
        <div className="nmad-login-caption"><LockKeyhole size={17} aria-hidden="true" /> Access is restricted to unauthorized administrators.</div>
      </aside>
      <section className="nmad-login-main">
        <header className="nmad-login-top">
          <div className="nmad-mobile-brand"><AdminBrand href="/admin/login" /></div>
          <Link href="/" className="nmad-back-store">View storefront <ArrowUpRight size={15} aria-hidden="true" /></Link>
          <ThemeToggle />
        </header>
        <div className="nmad-login-content">
          <div className="nmad-login-lock"><LockKeyhole size={27} strokeWidth={1.8} aria-hidden="true" /></div>
          <h1>Welcome back.</h1>
          <p>Sign in with your administrator account to continue.</p>
          <AdminLoginForm />
          <div className="nmad-login-support"><ShieldCheck size={20} aria-hidden="true" /><span>Only authorized NovaMart administrators can access this portal. Contact your store administrator if you need access.</span></div>
        </div>
        <footer className="nmad-login-footer">NovaMart Administration</footer>
      </section>
    </main>
  );
}
