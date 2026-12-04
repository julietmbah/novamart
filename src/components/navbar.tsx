"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { ArrowRight, ArrowUpRight, LayoutGrid, Menu, Search, ShoppingBag, X, UserRound, LogOut, LoaderCircle } from "lucide-react";
import ThemeToggle from "@/components/theme-toggle";
import { NAV_AUTH_CHANGED, useNavbarAuth } from "@/components/auth/use-navbar-auth";
import { logoutCustomer } from "@/lib/auth/session-actions";

export const categoryNames = ["Electronics", "Fashion", "Beauty", "Home & Lifestyle"] as const;
export type ShopCategory = (typeof categoryNames)[number] | "All";

type BrowseControls = {
  query: string;
  onQueryChange: (value: string) => void;
  onSearch: (value: string) => void;
  onCategory: (category: ShopCategory) => void;
  onClear: () => void;
};

export function NavbarLogo() {
  return (
    <Link href="/" className="nm-logo" aria-label="NovaMart home">
      <span className="nm-logo-mark"><ShoppingBag size={21} strokeWidth={2.1} aria-hidden="true" /></span>
      <span>NovaMart<span className="nm-logo-dot">.</span></span>
    </Link>
  );
}

export default function Navbar({ browse }: { browse?: BrowseControls }) {
  const router = useRouter();
  const pathname = usePathname();
  const status = useNavbarAuth(pathname);
  const [signingOut, setSigningOut] = useState(false);
  const [authError, setAuthError] = useState("");
  const busy = useRef(false);
  const [menu, setMenu] = useState(false);
  const [localQuery, setLocalQuery] = useState("");
  const query = browse?.query ?? localQuery;
  const home = pathname === "/";
  const homeLink = home ? "#top" : "/";
  const sectionLink = (section: string) => home ? `#${section}` : `/#${section}`;
  const closeMenu = () => setMenu(false);

  async function signOut() {
    if (busy.current) return;
    busy.current = true;
    setSigningOut(true);
    setAuthError("");
    try {
      const result = await logoutCustomer();
      if (!result.ok) { setAuthError(result.message); return; }
      closeMenu();
      window.dispatchEvent(new Event(NAV_AUTH_CHANGED));
      router.replace("/login");
      router.refresh();
    } catch {
      setAuthError("Unable to sign out. Please try again.");
    } finally { busy.current = false; setSigningOut(false); }
  }

  function changeQuery(value: string) {
    if (browse) browse.onQueryChange(value);
    else setLocalQuery(value);
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    closeMenu();
    const value = query.trim();
    if (browse) browse.onSearch(value);
    else router.push(value ? `/?q=${encodeURIComponent(value)}#products` : "/#products");
  }

  function chooseCategory(value: ShopCategory) {
    closeMenu();
    if (browse) browse.onCategory(value);
    else router.push(value === "All" ? "/#products" : `/?category=${encodeURIComponent(value)}#products`);
  }

  function clearSearch() {
    if (browse) browse.onClear();
    else setLocalQuery("");
  }

  return (
    <>
      <a href="#main-content" className="nm-skip">Skip to main content</a>
      <div className="nm-topline">
        <span><ShoppingBag size={13} aria-hidden="true" /> Your everyday shopping destination</span>
        <span className="nm-topline-right">Discover. Explore. Shop smarter.</span>
      </div>
      <header className="nm-header">
        <div className="nm-shell nm-header-inner">
          <NavbarLogo />
          <form className="nm-search" role="search" onSubmit={submitSearch}>
            <Search size={19} aria-hidden="true" />
            <input aria-label="Search products" placeholder="Search products or categories" value={query} onChange={(event) => changeQuery(event.target.value)} />
            {query && <button type="button" aria-label="Clear search" onClick={clearSearch}><X size={17} /></button>}
            <button type="submit" className="nm-search-submit" aria-label="Submit search"><ArrowRight size={18} /></button>
          </form>
          <div className="nm-header-actions">
            <ThemeToggle />
            {status === "customer" ? <>
              <Link href="/account" className="nm-signin inline-flex items-center gap-1.5" aria-current={pathname === "/account" ? "page" : undefined}><UserRound size={17} aria-hidden="true" /> My account</Link>
              <button type="button" onClick={signOut} disabled={signingOut} className="nm-button nm-primary nm-start disabled:opacity-70">{signingOut ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : <LogOut size={17} aria-hidden="true" />} {signingOut ? "Signing out" : "Sign out"}</button>
            </> : status === "guest" ? <>
              <Link href="/login" className="nm-signin" aria-current={pathname === "/login" ? "page" : undefined}>Sign in</Link>
              <Link href="/register" className="nm-button nm-primary nm-start" aria-current={pathname === "/register" ? "page" : undefined}>Get Started <ArrowUpRight size={15} /></Link>
            </> : status === "loading" ? <span className="nm-signin" role="status" aria-label="Checking account"><LoaderCircle size={19} className="animate-spin text-primary" aria-hidden="true" /></span> : <Link href="/account" className="nm-signin">Account</Link>}
            <button type="button" className="nm-icon-button nm-menu-button" aria-label={menu ? "Close navigation" : "Open navigation"} aria-expanded={menu} aria-controls="nm-mobile-nav" onClick={() => setMenu((value) => !value)}>{menu ? <X size={23} /> : <Menu size={23} />}</button>
          </div>
        </div>
        {authError && <p role="alert" className="nm-shell py-2 text-sm text-red-600 dark:text-red-400">{authError}</p>}
        <nav className="nm-desktop-nav nm-shell" aria-label="Main navigation">
          <Link href={homeLink} className={home ? "nm-nav-home" : undefined} aria-current={home ? "page" : undefined}>Home</Link>
          <Link href={sectionLink("categories")}><LayoutGrid size={15} /> Categories</Link>
          <button type="button" onClick={() => chooseCategory("All")}>Shop all</button>
          {categoryNames.map((name) => <button key={name} type="button" onClick={() => chooseCategory(name)}>{name}</button>)}
          <Link href={sectionLink("about")} className="nm-nav-about">About NovaMart</Link>
        </nav>
        {menu && <nav id="nm-mobile-nav" className="nm-mobile-nav nm-shell" aria-label="Mobile navigation">
          <Link href={homeLink} onClick={closeMenu}>Home</Link>
          <Link href={sectionLink("categories")} onClick={closeMenu}>Categories</Link>
          <button type="button" onClick={() => chooseCategory("All")}>Shop all</button>
          {categoryNames.map((name) => <button key={name} type="button" onClick={() => chooseCategory(name)}>{name}</button>)}
          <Link href={sectionLink("about")} onClick={closeMenu}>About NovaMart</Link>
          {status === "customer" ? <>
            <Link href="/account" onClick={closeMenu}>My account</Link>
            <button type="button" onClick={signOut} disabled={signingOut} className="nm-button nm-primary disabled:opacity-70">{signingOut ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : <LogOut size={17} aria-hidden="true" />} {signingOut ? "Signing out" : "Sign out"}</button>
          </> : status === "guest" ? <>
            <Link href="/login" onClick={closeMenu}>Sign in</Link>
            <Link href="/register" className="nm-button nm-primary" onClick={closeMenu}>Get Started <ArrowUpRight size={15} /></Link>
          </> : status === "loading" ? <span role="status">Checking account</span> : <Link href="/account" onClick={closeMenu}>Account</Link>}
        </nav>}
      </header>
    </>
  );
}
