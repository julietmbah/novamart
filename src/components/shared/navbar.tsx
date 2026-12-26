"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { ArrowRight, ArrowUpRight, LayoutGrid, Menu, Search, ShoppingBag, X, UserRound, LogOut, LoaderCircle, ChevronDown, Heart, ShoppingCart, Package, CreditCard } from "lucide-react";
import ToastViewport from "@/components/ui/toast";
import CartLink from "@/components/cart/cart-link";
import ThemeToggle from "@/components/shared/theme-toggle";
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
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!menu) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setMenu(false); menuButton.current?.focus(); }
    };
    const onOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !menuButton.current?.contains(target)) setMenu(false);
    };
    document.addEventListener("keydown", onEscape);
    document.addEventListener("pointerdown", onOutside);
    return () => { document.removeEventListener("keydown", onEscape); document.removeEventListener("pointerdown", onOutside); };
  }, [menu]);
  const [accountOpen,setAccountOpen]=useState(false);
  const accountRef=useRef<HTMLDivElement>(null);
  const accountButton=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!accountOpen)return;
    const outside=(event:PointerEvent)=>{if(!accountRef.current?.contains(event.target as Node))setAccountOpen(false);};
    const escape=(event:KeyboardEvent)=>{if(event.key==="Escape"){setAccountOpen(false);accountButton.current?.focus();}};
    document.addEventListener("pointerdown",outside);document.addEventListener("keydown",escape);
    return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape);};
  },[accountOpen]);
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
      setAccountOpen(false);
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
    if (browse && pathname === "/products") browse.onSearch(value);
    else router.push(value ? `/products?q=${encodeURIComponent(value)}` : "/products");
  }

  function chooseCategory(value: ShopCategory) {
    closeMenu();
    if (browse && pathname === "/products") browse.onCategory(value);
    else router.push(value === "All" ? "/products" : `/products?category=${encodeURIComponent(value)}`);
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
            <CartLink />
            {status === "customer" ? <>
              <div className="nm-account-menu" ref={accountRef}>
                <button
                  ref={accountButton}
                  type="button"
                  className="nm-account-trigger"
                  aria-label="My account"
                  aria-expanded={accountOpen}
                  aria-controls={accountOpen ? "nm-account-panel" : undefined}
                  onClick={() => { setMenu(false); setAccountOpen(v => !v); }}
                >
                  <UserRound size={18} aria-hidden="true" />
                  <span>My account</span>
                  <ChevronDown size={15} className="nm-account-chevron" aria-hidden="true" />
                </button>
                {accountOpen && (
                  <div id="nm-account-panel" className="nm-account-panel">
                    <span className="nm-account-label">YOUR ACCOUNT</span>
                    <Link href="/account" onClick={() => setAccountOpen(false)}><UserRound size={17} aria-hidden="true" /> My account</Link>
                    <Link href="/account/orders" onClick={() => setAccountOpen(false)}><Package size={17} aria-hidden="true" /> My orders</Link>
                    <Link href="/account/payments" onClick={() => setAccountOpen(false)}><CreditCard size={17} aria-hidden="true" /> Payment history</Link>
                    <Link href="/wishlist" onClick={() => setAccountOpen(false)}><Heart size={17} aria-hidden="true" /> My wishlist</Link>
                    <Link href="/cart" onClick={() => setAccountOpen(false)}><ShoppingCart size={17} aria-hidden="true" /> Shopping cart</Link>
                    <div className="nm-account-divider" aria-hidden="true" />
                    <button type="button" className="nm-account-logout" disabled={signingOut} onClick={() => void signOut()}>
                      {signingOut ? <LoaderCircle size={17} className="nmb-spin" aria-hidden="true" /> : <LogOut size={17} aria-hidden="true" />}
                      {signingOut ? "Signing out…" : "Sign out"}
                    </button>
                  </div>
                )}
              </div>
            </> : status === "guest" ? <>
              <Link href="/login" className="nm-signin" aria-current={pathname === "/login" ? "page" : undefined}>Sign in</Link>
              <Link href="/register" className="nm-button nm-primary nm-start" aria-current={pathname === "/register" ? "page" : undefined}>Get Started <ArrowUpRight size={15} /></Link>
            </> : status === "loading" ? <span className="nm-signin" role="status" aria-label="Checking account"><LoaderCircle size={19} className="animate-spin text-primary" aria-hidden="true" /></span> : <Link href="/account" className="nm-signin">Account</Link>}
            <button ref={menuButton} type="button" className="nm-icon-button nm-menu-button" aria-label={menu ? "Close navigation" : "Open navigation"} aria-expanded={menu} aria-controls={menu ? "nm-mobile-nav" : undefined} onClick={() => { setAccountOpen(false); setMenu(value => !value); }}>{menu ? <X size={23} /> : <Menu size={23} />}</button>
          </div>
        </div>
        {authError && <p role="alert" className="nm-shell py-2 text-sm text-red-600 dark:text-red-400">{authError}</p>}
        <nav className="nm-desktop-nav nm-shell" aria-label="Main navigation">
          <Link href={homeLink} className={home ? "nm-nav-home" : undefined} aria-current={home ? "page" : undefined}>Home</Link>
          <Link href="/products#catalogue-categories"><LayoutGrid size={15} /> Categories</Link>
          <button type="button" onClick={() => chooseCategory("All")}>Shop all</button>
          {categoryNames.map((name) => <button key={name} type="button" onClick={() => chooseCategory(name)}>{name}</button>)}
          <Link href={sectionLink("about")} className="nm-nav-about">About NovaMart</Link>
        </nav>
        {menu && <nav ref={menuRef} id="nm-mobile-nav" className="nm-mobile-nav nm-shell" aria-label="Mobile navigation">
          <Link href={homeLink} onClick={closeMenu}>Home</Link>
          <Link href="/products#catalogue-categories" onClick={closeMenu}>Categories</Link>
          <button type="button" onClick={() => chooseCategory("All")}>Shop all</button>
          {categoryNames.map((name) => <button key={name} type="button" onClick={() => chooseCategory(name)}>{name}</button>)}
          <Link href={sectionLink("about")} onClick={closeMenu}>About NovaMart</Link>
          {status === "customer" ? <>
            <Link href="/account" onClick={closeMenu}>My account</Link>
            <Link href="/account/orders" onClick={closeMenu}>My orders</Link>
            <Link href="/account/payments" onClick={closeMenu}>Payment history</Link>
            <Link href="/wishlist" onClick={closeMenu}>My wishlist</Link>
            <Link href="/cart" onClick={closeMenu}>Shopping cart</Link>
            <button type="button" onClick={signOut} disabled={signingOut} className="nm-button nm-primary disabled:opacity-70">{signingOut ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : <LogOut size={17} aria-hidden="true" />} {signingOut ? "Signing out" : "Sign out"}</button>
          </> : status === "guest" ? <>
            <Link href="/login" onClick={closeMenu}>Sign in</Link>
            <Link href="/register" className="nm-button nm-primary" onClick={closeMenu}>Get Started <ArrowUpRight size={15} /></Link>
          </> : status === "loading" ? <span role="status">Checking account</span> : <Link href="/account" onClick={closeMenu}>Account</Link>}
        </nav>}
      </header>
      <ToastViewport />
    </>
  );
}
