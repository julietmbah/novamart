"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";
import { ArrowRight, ArrowUpRight, LayoutGrid, Menu, Search, ShoppingBag, X } from "lucide-react";
import ThemeToggle from "@/components/theme-toggle";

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
  const [menu, setMenu] = useState(false);
  const [localQuery, setLocalQuery] = useState("");
  const query = browse?.query ?? localQuery;
  const home = pathname === "/";
  const homeLink = home ? "#top" : "/";
  const sectionLink = (section: string) => home ? `#${section}` : `/#${section}`;
  const closeMenu = () => setMenu(false);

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
            <Link href="/login" className="nm-signin" aria-current={pathname === "/login" ? "page" : undefined}>Sign in</Link>
            <Link href="/register" className="nm-button nm-primary nm-start" aria-current={pathname === "/register" ? "page" : undefined}>Get Started <ArrowUpRight size={15} /></Link>
            <button type="button" className="nm-icon-button nm-menu-button" aria-label={menu ? "Close navigation" : "Open navigation"} aria-expanded={menu} aria-controls="nm-mobile-nav" onClick={() => setMenu((value) => !value)}>{menu ? <X size={23} /> : <Menu size={23} />}</button>
          </div>
        </div>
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
          <Link href="/login" onClick={closeMenu}>Sign in</Link>
          <Link href="/register" className="nm-button nm-primary" onClick={closeMenu}>Get Started <ArrowUpRight size={15} /></Link>
        </nav>}
      </header>
    </>
  );
}
