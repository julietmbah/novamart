"use client";
import { useState } from "react";
import CatalogueImage from "./catalogue-image";
import type { ProductImage } from "@/lib/catalogue/types";
export default function ProductGallery({images,name}: {images:ProductImage[];name:string}) {
 const [index,setIndex] = useState(0);
 const current = images[index];
 return <div className="nmc-gallery"><div className="nmc-gallery-main"><CatalogueImage src={current?.image_url} alt={current?.alt_text || name} sizes="(max-width: 760px) 90vw, 540px" eager/></div>{images.length>1 && <div className="nmc-thumbnails" role="group" aria-label="Product photos">{images.map((img,i)=><button key={i} onClick={()=>setIndex(i)} aria-label={`View image ${i+1}`} aria-pressed={index===i}><CatalogueImage src={img.image_url} alt="" sizes="90px"/></button>)}</div>}</div>;
}
