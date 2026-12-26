"use client";

import Image from "next/image";
import { useState } from "react";

const photos = {
  // Registration photographs
  shopping: "1483985988355-763728e1935b",
  fashion: "1543163521-1bf539c55dd2",
  skincare: "1608248543803-ba4f8c70ae0b",

  // Sign-in photographs
  workspace: "1496181133206-80ce9b88a853",
  smartphone: "1512499617640-c74ae3a79d37",
  smartwatch: "1546868871-7041f2a55e12",
  interior: "1505693416388-ac5ce068fe85",
} as const;

export type AuthPhoto = keyof typeof photos;

const fallbacks: Record<AuthPhoto, string> = {
  shopping: "sneakers",
  fashion: "sneakers",
  skincare: "beauty",
  workspace: "phone",
  smartphone: "phone",
  smartwatch: "watch",
  interior: "home",
};

type AuthProductImageProps = {
  name: AuthPhoto;
  wide?: boolean;
};

export default function AuthProductImage({
  name,
  wide = false,
}: AuthProductImageProps) {
  const [failed, setFailed] = useState(false);

  const src = failed
    ? `/images/novamart-fallbacks/${fallbacks[name]}.svg`
    : `https://images.unsplash.com/photo-${photos[name]}?auto=format&fit=crop&w=${wide ? 1600 : 1000}&q=90`;

  return (
    <Image
      src={src}
      alt=""
      fill
      sizes={
        wide
          ? "(min-width: 1024px) 40vw, 1px"
          : "(min-width: 1024px) 20vw, 1px"
      }
      className="object-cover"
      unoptimized
      loading={wide ? "eager" : "lazy"}
      onError={() => setFailed(true)}
    />
  );
}