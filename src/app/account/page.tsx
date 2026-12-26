import { getCustomerUser } from "@/lib/auth/customer-identity";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import {
  ArrowRight, ArrowUpRight, ChevronRight, CircleCheck, CreditCard, LayoutDashboard,
  LoaderCircle, Mail, MapPin, ShieldCheck, ShoppingBag, Package, KeyRound, UserRound,
} from "lucide-react";
import Navbar from "@/components/shared/navbar";
import AddressManager from "@/components/checkout/address-manager";
import ProfileForm from "@/components/auth/profile-form";
import SignOutButton from "@/components/auth/sign-out-button";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "My account",
  robots: { index: false, follow: false },
};

async function AccountContent() {
  await connection();
  const supabase = await createClient();
  const { data, error } = await getCustomerUser(supabase);
  if (error || !data.user?.email_confirmed_at) redirect("/login");
  const user = data.user;
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("full_name, phone")
    .eq("id", user.id)
    .maybeSingle();
  const name: string =
    typeof profile?.full_name === "string"
      ? profile.full_name.trim() || "Customer"
      : "Customer";
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part: string) => Array.from(part)[0] ?? "")
    .join("")
    .toUpperCase();
  const firstName = name.split(/\s+/)[0];

  return (
    <div className="nma-shell">
      <nav className="nma-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link><ChevronRight size={14} aria-hidden="true" />
        <span aria-current="page">My account</span>
      </nav>
      <div className="nma-page-heading">
        <div><h1>My account</h1><p>Manage your NovaMart profile and account preferences.</p></div>
        <Link href="/products" className="nma-outline nma-shop-top"><ShoppingBag size={18} aria-hidden="true" /> Continue shopping <ArrowUpRight size={16} aria-hidden="true" /></Link>
      </div>
      <div className="nma-layout">
        <aside className="nma-sidebar nma-card">
          <div className="nma-identity">
            <span className="nma-avatar" aria-hidden="true">{initials}</span>
            <div className="nma-identity-text"><strong>{name}</strong><span>{user.email}</span></div>
          </div>
          <div className="nma-side-label">ACCOUNT</div>
          <nav className="nma-side-nav" aria-label="Account sections">
            <a href="#overview"><LayoutDashboard size={19} aria-hidden="true" /> Overview</a>
            <Link href="/account/orders"><Package size={19} aria-hidden="true" /> My orders</Link>
            <Link href="/account/payments"><CreditCard size={19} aria-hidden="true" /> Payment history</Link>
            <a href="#personal-information"><UserRound size={19} aria-hidden="true" /> Personal information</a>
            <a href="#delivery-addresses"><MapPin size={19} aria-hidden="true" /> Delivery addresses</a>
            <a href="#account-security"><ShieldCheck size={19} aria-hidden="true" /> Account security</a>
          </nav>
          <div className="nma-side-bottom"><Link href="/products"><ShoppingBag size={19} aria-hidden="true" /> Browse products <ArrowUpRight size={15} aria-hidden="true" /></Link><SignOutButton /></div>
        </aside>
        <div className="nma-content">
          <section id="overview" className="nma-hero" aria-labelledby="nma-welcome">
            <div className="nma-hero-copy">
              <span className="nma-eyebrow">YOUR PERSONAL SHOPPING SPACE</span>
              <h2 id="nma-welcome">Welcome back, {firstName}.</h2>
              <p>Make NovaMart yours. Manage your personal information, keep your account secure and discover something new.</p>
              <Link href="/account/orders" className="nma-outline nma-orders-link"><Package size={17} aria-hidden="true" /> My orders <ArrowRight size={16} aria-hidden="true" /></Link>
              <span className="nma-verified-hero"><CircleCheck size={16} aria-hidden="true" /> Email verified</span>
            </div>
            <div className="nma-hero-art" aria-hidden="true"><div className="nma-art-ring"><ShoppingBag size={56} strokeWidth={1.35} /><span><ShieldCheck size={23} strokeWidth={1.8} /></span></div></div>
          </section>
          <div className="nma-detail-grid">
            <section id="personal-information" className="nma-card nma-panel" aria-labelledby="nma-profile-heading">
              <header className="nma-panel-heading"><span className="nma-icon"><UserRound size={22} aria-hidden="true" /></span><div><h2 id="nma-profile-heading">Personal information</h2><p>Keep your contact details up to date.</p></div></header>
              {profileError || !profile ? <div className="nma-notice nma-notice-error" role="alert">Your profile could not be loaded. Refresh the page to try again.</div> : <ProfileForm fullName={profile.full_name} phone={profile.phone ?? ""} />}
              <div className="nma-email"><span className="nma-icon nma-icon-small"><Mail size={18} aria-hidden="true" /></span><div className="nma-email-copy"><span>Email address</span><strong>{user.email}</strong><small>Email changes are not available yet.</small></div><span className="nma-verified"><CircleCheck size={15} aria-hidden="true" /> Verified</span></div>
            </section>
            <div className="nma-secondary">
              <section id="account-security" className="nma-card nma-panel" aria-labelledby="nma-security-heading">
                <header className="nma-panel-heading"><span className="nma-icon"><ShieldCheck size={22} aria-hidden="true" /></span><div><h2 id="nma-security-heading">Account security</h2><p>Manage your password.</p></div></header>
                <div className="nma-security-info"><KeyRound size={19} aria-hidden="true" /><div><strong>Password</strong><p>Request a secure reset link to change your password.</p></div></div>
                <Link href="/forgot-password" className="nma-outline nma-full">Reset password <ArrowRight size={16} aria-hidden="true" /></Link>
              </section>
              <section className="nma-card nma-panel nma-shopping">
                <span className="nma-icon"><ShoppingBag size={23} aria-hidden="true" /></span>
                <h2>Find your next favourite</h2><p>Explore electronics, fashion, beauty and home essentials.</p>
                <Link href="/products" className="nma-primary nma-full">Explore the store <ArrowRight size={17} aria-hidden="true" /></Link>
              </section>
            </div>
          </div>
          <AddressManager userId={user.id} />
        </div>
      </div>
      <footer className="nma-footer"><span>NovaMart — Shop smarter. Live better.</span><span><ShieldCheck size={15} aria-hidden="true" /> Your account details are protected.</span></footer>
    </div>
  );
}

function AccountLoading() {
  return <div className="nma-shell" role="status" aria-live="polite"><div className="nma-loading-label"><LoaderCircle size={19} aria-hidden="true" /> Loading your account</div><div className="nma-layout nma-skeleton" aria-hidden="true"><div className="nma-card nma-skeleton-side"/><div className="nma-content"><div className="nma-card nma-skeleton-hero"/><div className="nma-detail-grid"><div className="nma-card nma-skeleton-panel"/><div className="nma-card nma-skeleton-panel"/></div></div></div></div>;
}

export default function AccountPage() {
  return <div id="top" className="nm-store nma-page"><Navbar /><main id="main-content" tabIndex={-1} className="nma-main"><Suspense fallback={<AccountLoading />}><AccountContent /></Suspense></main></div>;
}
