import Link from "next/link";
import { NavbarLogo } from "@/components/shared/navbar";
export default function CatalogueFooter() {
  return <footer className="nm-footer"><div className="nm-shell nm-footer-inner"><div><NavbarLogo/><p>Discover. Explore. Shop smarter.</p></div><div><h3>Explore</h3><Link href="/products">Shop all products</Link><Link href="/#about">About NovaMart</Link></div><div><h3>Account</h3><Link href="/account">My account</Link><Link href="/forgot-password">Password help</Link></div></div><div className="nm-shell nm-footer-bottom"><span>© 2026 NovaMart. All rights reserved.</span><span>Designed for a better everyday shopping experience.</span></div></footer>;
}
