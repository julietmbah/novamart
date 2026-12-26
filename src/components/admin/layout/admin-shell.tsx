"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronDown, LogOut, Menu, PanelLeftClose, PanelLeftOpen, ShieldCheck, X } from "lucide-react";
import ThemeToggle from "@/components/shared/theme-toggle";
import { adminLogout } from "@/lib/admin/auth/actions";
import { adminHref, type AdminSection } from "@/lib/admin/navigation";
import AdminBrand from "./admin-brand";
import AdminSectionIcon from "./admin-icons";

type Props = {
  email: string;
  roleLabel: string;
  sections: AdminSection[];
  children: ReactNode;
};

const groups: AdminSection["group"][] = ["Overview", "Store management", "Administration"];

function Sidebar({ sections, current, onNavigate }: { sections: AdminSection[]; current: string; onNavigate?: () => void }) {
  return (
    <>
      <div className="nmad-side-brand"><AdminBrand onNavigate={onNavigate} /></div>
      <nav className="nmad-navigation" aria-label="Administrator navigation">
        {groups.map(group => {
          const items = sections.filter(section => section.group === group);
          return items.length > 0 && (
            <div className="nmad-nav-group" key={group}>
              <p className="nmad-nav-heading">{group}</p>
              {items.map(section => (
                <Link key={section.slug} href={adminHref(section.slug)} onClick={onNavigate}
                  className={`nmad-nav-link${current === section.slug ? " is-current" : ""}`}
                  aria-current={current === section.slug ? "page" : undefined} title={section.title} aria-label={section.title}>
                  <AdminSectionIcon name={section.icon} />
                  <span>{section.title}</span>
                </Link>
              ))}
            </div>
          );
        })}
      </nav>
      <div className="nmad-side-footer">
        <Link href="/" className="nmad-nav-link" title="View storefront" aria-label="View storefront"><ArrowUpRight size={20} aria-hidden="true" /><span>View storefront</span></Link>
        <form action={adminLogout}><button type="submit" className="nmad-nav-link nmad-side-logout" title="Sign out" aria-label="Sign out"><LogOut size={20} aria-hidden="true" /><span>Sign out</span></button></form>
      </div>
    </>
  );
}

export default function AdminShell({ email, roleLabel, sections, children }: Props) {
  const current = useSelectedLayoutSegment() ?? "";
  const [collapsed, setCollapsed] = useState(false);
  const mobileMenu = useRef<HTMLDialogElement>(null);
  const profile = useRef<HTMLDetailsElement>(null);
  const currentTitle = sections.find(section => section.slug === current)?.title ?? "Dashboard";
  const initial = email.charAt(0).toUpperCase() || "A";
  function closeMobile() { mobileMenu.current?.close(); }
  return (
    <div className={`nmad-workspace${collapsed ? " nmad-collapsed" : ""}`}>
      <a href="#admin-main" className="nm-skip">Skip to content</a>
      <aside className="nmad-sidebar"><Sidebar sections={sections} current={current} /></aside>
      <dialog ref={mobileMenu} className="nmad-mobile-drawer" aria-label="Administrator menu">
        <div className="nmad-drawer-close"><button type="button" title="Close navigation" aria-label="Close navigation" onClick={closeMobile}><X size={22} /></button></div>
        <Sidebar sections={sections} current={current} onNavigate={closeMobile} />
      </dialog>
      <div className="nmad-main-area">
        <header className="nmad-header">
          <div className="nmad-header-leading">
            <button type="button" className="nmad-icon-btn nmad-desktop-toggle" onClick={() => setCollapsed(value => !value)}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed}>
              {collapsed ? <PanelLeftOpen size={21} /> : <PanelLeftClose size={21} />}
            </button>
            <button type="button" className="nmad-icon-btn nmad-mobile-toggle" onClick={() => mobileMenu.current?.showModal()} aria-label="Open navigation"><Menu size={22} /></button>
            <div className="nmad-breadcrumb"><span>Administration</span><b aria-hidden="true">/</b><strong>{currentTitle}</strong></div>
          </div>
          <div className="nmad-header-actions">
            <ThemeToggle />
            <details ref={profile} className="nmad-profile" onKeyDown={event => { if (event.key === "Escape") { if (profile.current) profile.current.open = false; profile.current?.querySelector("summary")?.focus(); } }}>
              <summary>
                <span className="nm-sr-only">Account menu</span>
                <span className="nmad-avatar" aria-hidden="true">{initial}</span>
                <span className="nmad-profile-label"><strong>Administrator</strong><small>{roleLabel}</small></span>
                <ChevronDown size={15} aria-hidden="true" />
              </summary>
              <div className="nmad-profile-menu">
                <div className="nmad-profile-identity"><strong>{roleLabel}</strong><span>{email}</span></div>
                <Link href="/admin#your-access" onClick={() => { if (profile.current) profile.current.open = false; }}><ShieldCheck size={18} /> My access</Link>
                <form action={adminLogout}><button type="submit"><LogOut size={18} /> Sign out</button></form>
              </div>
            </details>
          </div>
        </header>
        <main id="admin-main" className="nmad-main" tabIndex={-1}>{children}</main>
        <footer className="nmad-footer"><span>NovaMart Administration</span><Link href="/">View storefront <ArrowUpRight size={14} aria-hidden="true" /></Link></footer>
      </div>
    </div>
  );
}
