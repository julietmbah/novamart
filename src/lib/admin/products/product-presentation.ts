import type { AdminProductRow } from "./products";

/** Presentation only: keep the reservation-aware database stock state authoritative. */
export function productStockPresentation(product: Pick<AdminProductRow, "hasVariants" | "activeSkus" | "stockState">) {
  if (product.hasVariants && product.activeSkus === 0) {
    return {label: "No active variants", detail: "Enable a variant to sell this product."};
  }
  if (product.stockState === "low_stock" && product.hasVariants) {
    return {label: "Variant stock low", detail: "One or more enabled variants are at or below the stock alert threshold."};
  }
  if (product.stockState === "low_stock") {
    return {label: "Low stock", detail: "Available units are at or below the stock alert threshold."};
  }
  if (product.stockState === "out_of_stock") {
    return {label: "Out of stock", detail: null};
  }
  return {label: "In stock", detail: null};
}

/** Common colours with display names; a custom swatch is still allowed. */
export const colourPresets = [
  {name: "Black", hex: "#000000"}, {name: "White", hex: "#FFFFFF"},
  {name: "Grey", hex: "#808080"}, {name: "Red", hex: "#FF0000"},
  {name: "Burgundy", hex: "#800020"}, {name: "Pink", hex: "#FFC0CB"},
  {name: "Orange", hex: "#FFA500"}, {name: "Yellow", hex: "#FFFF00"},
  {name: "Green", hex: "#008000"}, {name: "Olive", hex: "#808000"},
  {name: "Teal", hex: "#008080"}, {name: "Blue", hex: "#0000FF"},
  {name: "Sky blue", hex: "#87CEEB"}, {name: "Navy blue", hex: "#000080"},
  {name: "Purple", hex: "#800080"}, {name: "Brown", hex: "#A52A2A"},
  {name: "Beige", hex: "#F5F5DC"}, {name: "Cream", hex: "#FFFDD0"},
  {name: "Gold", hex: "#FFD700"}, {name: "Silver", hex: "#C0C0C0"},
] as const;

export const validColourSwatch = (value: string) => /^#[0-9a-f]{6}$/i.test(value);
export function colourSwatchSelection(hex: string): string {
  if (!hex) return "";
  return colourPresets.find(preset => preset.hex === hex.toUpperCase())?.hex ?? "custom";
}

/** Size choices are suggestions, not a conversion chart or supplier size validation. */
const internationalSizes = ["XXS","XS","S","M","L","XL","XXL","3XL","4XL","5XL","6XL"];
const numericSizes = (start: number, end: number, step: number) =>
  Array.from({length: Math.floor((end-start)/step)+1}, (_, index) => String(start+index*step));
const sizeSuggestions: Record<string, readonly string[]> = {
  EU: numericSizes(16,60,.5),
  UK: numericSizes(0,24,.5),
  US: numericSizes(0,24,.5),
  INT: internationalSizes,
  BAG: ["One size","Small","Medium","Large","Extra large"],
  "": ["One size", ...internationalSizes],
};
export const sizeSystemLabels: Record<string, string> = {
  "": "Not applicable", EU: "European (EU)", UK: "United Kingdom (UK)",
  US: "United States (US)", INT: "International (INT)", BAG: "Bag sizes (BAG)",
};
export function sizeSystemLabel(system: string|null): string {
  return sizeSystemLabels[system??""]??(system||"Not applicable");
}

type VariantChoiceSource = {
  id: string; active: boolean; options: Record<string,string>;
  sizeSystem: string|null; colourHex: string|null;
};

/** Normalized comparison is only for suggestions. Never rewrite a stored option value. */
const normal = (value: string) => value.trim().toLowerCase();

export function variantAttributeChoices(
  kind: "size"|"colour", system: string, variants: readonly VariantChoiceSource[],
): string[] {
  const existing = variants
    .filter(variant => kind==="colour" || (variant.sizeSystem??"")===system)
    .map(variant => variant.options[kind])
    .filter((value): value is string => typeof value==="string" && Boolean(value.trim()));
  const presets = kind==="colour" ? colourPresets.map(colour=>colour.name) : sizeSuggestions[system]??sizeSuggestions[""];
  const seen=new Set<string>();
  return [...existing,...presets].filter(value=>{
    if(kind==="colour"&&/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(value.trim())) return false;
    const key=normal(value);
    if(seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Use the actual saved swatch for an existing name before suggesting a preset. */
export function suggestedColourSwatch(name: string, variants: readonly VariantChoiceSource[]): string {
  if(!name.trim()) return "";
  const existing=variants.filter(variant=>normal(variant.options.colour??"")===normal(name));
  if(existing.length) return existing.find(variant=>variant.colourHex!==null&&validColourSwatch(variant.colourHex))?.colourHex??"";
  return colourPresets.find(colour=>normal(colour.name)===normal(name))?.hex??"";
}

/** A size system is shared by enabled variants. null means deliberately no size system. */
export function sharedVariantSizeSystem(variants: readonly VariantChoiceSource[], editingId: string|null) {
  const reference=variants.find(variant=>variant.id!==editingId&&variant.active&&Object.hasOwn(variant.options,"size"));
  return reference ? {shared:true as const, system:reference.sizeSystem??""} : {shared:false as const,system:""};
}
