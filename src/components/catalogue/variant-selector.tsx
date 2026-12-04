"use client";

import AddToCart from "@/components/cart/add-to-cart";
import { useId, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { money, type Product } from "@/lib/catalogue/types";

const labels: Record<string, string> = { colour: "Colour", size: "Size" };
const sizes: Record<string, string> = { INT: "International", EU: "EU", UK: "UK", US: "US", BAG: "Bag" };
const rank = (key: string) => key === "colour" ? 0 : key === "size" ? 1 : 2;

export default function VariantSelector({ product }: { product: Product }) {
  const colourId = useId();
  const variants = product.variants;
  const keys = [...new Set(variants.flatMap(v => Object.keys(v.options)))].sort((a,b) => rank(a)-rank(b) || a.localeCompare(b));
  const valuesFor = (key: string) => [...new Set(variants.map(v => v.options[key]).filter(Boolean))];
  const [selected, setSelected] = useState<Record<string,string>>(() => Object.fromEntries(keys.flatMap(k => {
    const values = [...new Set(variants.map(v => v.options[k]).filter(Boolean))];
    return values.length === 1 ? [[k,values[0]]] : [];
  })));
  const matches = variants.filter(v => Object.entries(selected).every(([key,value]) => v.options[key] === value));
  const variant = keys.length > 0 && keys.every(k => selected[k]) && matches.length === 1 ? matches[0] : undefined;
  const cheapest = [...matches].sort((a,b) => a.price-b.price)[0];
  const price = variant?.price ?? cheapest?.price ?? product.price;
  const original = variant ? variant.compare_at_price : cheapest ? cheapest.compare_at_price : product.compare_at_price;
  const stock = product.has_variants ? (variant ? variant.stock_quantity : matches.reduce((sum,v) => sum+v.stock_quantity,0)) : product.stock_quantity;
  const system = variants.find(v=>v.size_system)?.size_system;
  const colours = valuesFor("colour");
  const colourHex = variants.find(v=>v.options.colour===selected.colour)?.colour_hex;

  function choose(key: string, value: string) {
    setSelected(previous => {
      const next = {...previous};
      if (value) next[key] = value;
      else delete next[key];
      if (variants.some(v => Object.entries(next).every(([k,val]) => v.options[k] === val))) return next;
      // Keep the newly chosen option and any compatible previous choices.
      const compatible: Record<string,string> = value ? {[key]:value} : {};
      for (const k of keys) {
        if (k === key || !next[k]) continue;
        const candidate = {...compatible,[k]:next[k]};
        if (variants.some(v=>Object.entries(candidate).every(([field,val])=>v.options[field]===val))) compatible[k]=next[k];
      }
      return compatible;
    });
  }
  const discount = original != null && original > price ? Math.round((1-price/original)*100) : 0;
  return <div className="nmv-selector">
    <div className="nmc-price nmv-price"><strong>{product.has_variants && !variant && new Set(matches.map(v=>v.price)).size>1 ? "From " : ""}{money(price)}</strong>{discount>0 && original!=null && <><del>{money(original)}</del><span className="nmc-discount nmv-discount">-{discount}%</span></>}</div>
    {product.has_variants && colours.length>0 && <div className="nmv-colour-field">
      <label htmlFor={colourId}>Colour</label>
      <div className="nmv-select-wrap">
        {colourHex && <span className="nmv-select-swatch nmv-swatch" style={{backgroundColor:colourHex}} aria-hidden="true"/>}
        <select id={colourId} className={`nmv-select${colourHex ? " has-swatch" : ""}`} value={selected.colour ?? ""} onChange={e=>choose("colour",e.target.value)} aria-describedby={colours.length>1 ? `${colourId}-note` : undefined}>
          <option value="">Select a colour</option>
          {colours.map(colour=><option key={colour} value={colour}>{colour}{variants.some(v=>v.options.colour===colour && v.stock_quantity>0) ? "" : " — Sold out"}</option>)}
        </select>
        <ChevronDown className="nmv-select-chevron" size={18} aria-hidden="true"/>
      </div>
      {selected.colour && <p className="nmv-summary">Selected colour: {selected.colour}</p>}
      {colours.length>1 && <p id={`${colourId}-note`} className="nmv-colour-note">Photos show the original sample. Colour-specific photos are not available yet.</p>}
    </div>}
    {product.has_variants && keys.filter(key=>key!=="colour").map(key=> {
      const values = valuesFor(key);
      return <fieldset key={key} className="nmv-options"><legend>{labels[key] ?? key}{key === "size" && system && system !== "BAG" ? ` (${sizes[system] ?? system})` : ""}: <span>{selected[key] ?? "Select an option"}</span></legend><div className="nmv-choices">{values.map(value=>{
        const rows = variants.filter(v=>v.options[key]===value && (!selected.colour || v.options.colour===selected.colour));
        const available = rows.some(v=>v.stock_quantity>0);
        return <button key={value} type="button" aria-pressed={selected[key]===value} className="nmv-choice" data-soldout={!available} disabled={!rows.length} onClick={()=>choose(key,value)}>{value}{selected[key]===value && <Check size={14} aria-hidden="true"/>}{!rows.length ? <small>Unavailable</small> : !available && <small>Sold out</small>}</button>;
      })}</div></fieldset>;
    })}
    <p className={`nmc-stock ${stock===0?"nmc-stock-out":stock<=5&&(variant||!product.has_variants)?"nmc-stock-low":""}`} role="status"><span/>{stock===0 ? "Out of stock" : product.has_variants && !variant ? "Select your options to confirm availability" : stock<=5 ? `Only ${stock} left` : "In stock"}</p>
    {product.has_variants && !variants.length && <p className="nmc-muted">No product options are currently available.</p>}
    {variant && <div className="nmv-selected"><Check size={17}/><div><strong>Selected configuration</strong><p>{keys.map(k=>`${labels[k]??k}: ${variant.options[k]}`).join(" · ")}</p></div></div>}
    <AddToCart key={variant?.id ?? "unselected"} productId={product.id} variantId={variant?.id ?? null} stock={stock} ready={!product.has_variants || Boolean(variant)}/>
  </div>;
}
