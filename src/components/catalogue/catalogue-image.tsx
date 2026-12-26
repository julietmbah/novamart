"use client";
import Image from "next/image";
import { useState } from "react";
import { ImageOff } from "lucide-react";
import { isCatalogueImageSource, productImagePrefix } from "@/lib/catalogue/image-source";
import styles from "./catalogue-image.module.css";
export default function CatalogueImage({src, alt, sizes = "(max-width: 600px) 90vw, 240px", eager = false, staffPreview = false}: {src?: string | null; alt: string; sizes?: string; eager?: boolean; staffPreview?: boolean}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!isCatalogueImageSource(src) || failed === src) return <div className="nmc-image-fallback" role={alt ? "img" : undefined} aria-label={alt ? `${alt} — image unavailable` : undefined} aria-hidden={alt ? undefined : true}><ImageOff size={29} aria-hidden="true"/><span>Image unavailable</span></div>;
  const imageSrc = staffPreview && src.startsWith(productImagePrefix) ? "/api/admin/media/" + src.slice(productImagePrefix.length) : src;
  return <Image src={imageSrc} alt={alt} fill unoptimized sizes={sizes} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "auto"} onError={() => setFailed(src)} className={src.startsWith(productImagePrefix)?`nmc-photo ${styles.managedPhoto}`:"nmc-photo"} />;
}
