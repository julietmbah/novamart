"use client";
import Image from "next/image";
import { useState } from "react";
import { ImageOff } from "lucide-react";
export default function CatalogueImage({src, alt, sizes = "(max-width: 600px) 90vw, 240px", eager = false}: {src?: string | null; alt: string; sizes?: string; eager?: boolean}) {
  const [failed, setFailed] = useState<string | null>(null);
  let allowed = false;
  try { const url = new URL(src ?? ""); allowed = url.protocol === "https:" && url.hostname === "cdn.dummyjson.com" && url.pathname.startsWith("/product-images/"); } catch { /* Missing image */ }
  if (!src || !allowed || failed === src) return <div className="nmc-image-fallback" role="img" aria-label={`${alt} — image unavailable`}><ImageOff size={29} aria-hidden="true"/><span>Image unavailable</span></div>;
  return <Image src={src} alt={alt} fill unoptimized sizes={sizes} loading={eager ? "eager" : "lazy"} onError={() => setFailed(src)} className="nmc-photo" />;
}
