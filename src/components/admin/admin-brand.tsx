import Link from "next/link";
import { ShoppingBag } from "lucide-react";

export default function AdminBrand({ href = "/admin", onNavigate }: { href?: string; onNavigate?: () => void }) {
  return (
    <Link href={href} onClick={onNavigate} className="nmad-brand" aria-label="NovaMart administration">
      <span className="nmad-brand-mark"><ShoppingBag size={23} strokeWidth={2} aria-hidden="true" /></span>
      <span className="nmad-brand-text"><strong>NovaMart<span>.</span></strong><small>Administration</small></span>
    </Link>
  );
}
