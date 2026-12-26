import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {colourPresets,colourSwatchSelection,validColourSwatch,productStockPresentation,variantAttributeChoices,sharedVariantSizeSystem,suggestedColourSwatch,sizeSystemLabel} from "../src/lib/admin/products/product-presentation.ts";

assert.ok(colourPresets.length >= 15);
assert.equal(new Set(colourPresets.map(c=>c.hex)).size,colourPresets.length);
for(const preset of colourPresets){
  assert.ok(preset.name.trim());
  assert.ok(validColourSwatch(preset.hex));
  assert.equal(colourSwatchSelection(preset.hex.toLowerCase()),preset.hex);
}
assert.equal(colourSwatchSelection(""),"");
assert.equal(colourSwatchSelection("#123456"),"custom");
assert.equal(colourSwatchSelection("#008000"),"#008000");
for(const invalid of ["Green","#123","#1234567","url(red)","#GGGGGG",""])assert.equal(validColourSwatch(invalid),false);

const puma={hasVariants:true,activeSkus:24,stockState:"low_stock",available:102};
assert.equal(productStockPresentation(puma).label,"Variant stock low");
assert.match(productStockPresentation(puma).detail,/One or more enabled variants/);
assert.equal(productStockPresentation({...puma,activeSkus:1}).label,"Variant stock low");
assert.equal(productStockPresentation({...puma,stockState:"out_of_stock",available:0}).label,"Out of stock");
assert.equal(productStockPresentation({...puma,activeSkus:0,stockState:"out_of_stock",available:0}).label,"No active variants");
const lipstick={hasVariants:false,activeSkus:1,stockState:"in_stock",available:27};
assert.equal(productStockPresentation(lipstick).label,"In stock");
assert.equal(productStockPresentation({...lipstick,stockState:"low_stock",available:2}).label,"Low stock");

// Existing catalogue values use their exact saved spelling and size system.
const sizes=[
  {id:"a",active:true,options:{size:"42⅓",colour:"Navy Blue"},sizeSystem:"EU",colourHex:"#243958"},
  {id:"b",active:true,options:{size:"39",colour:"Black"},sizeSystem:"EU",colourHex:"#222222"},
  {id:"c",active:false,options:{size:"M",colour:"Forest green"},sizeSystem:"INT",colourHex:"#527C61"},
  {id:"d",active:false,options:{size:"One size",colour:"As pictured"},sizeSystem:"BAG",colourHex:null},
  {id:"e",active:false,options:{colour:"#FF0000"},sizeSystem:null,colourHex:null},
];
assert.deepEqual(sharedVariantSizeSystem(sizes,null),{shared:true,system:"EU"});
assert.deepEqual(sharedVariantSizeSystem(sizes,"a"),{shared:true,system:"EU"});
assert.deepEqual(sharedVariantSizeSystem([sizes[0]],"a"),{shared:false,system:""});
assert.deepEqual(sharedVariantSizeSystem(sizes.filter(v=>!v.active),null),{shared:false,system:""});
assert.deepEqual(sharedVariantSizeSystem([{...sizes[0],sizeSystem:null}],null),{shared:true,system:""});
assert.equal(sizeSystemLabel("EU"),"European (EU)");
assert.equal(sizeSystemLabel(null),"Not applicable");
const eu=variantAttributeChoices("size","EU",sizes);
assert.equal(eu[0],"42⅓");
assert.ok(eu.includes("39")&&eu.includes("40.5")&&eu.includes("60"));
assert.ok(!eu.includes("M")&&!eu.includes("One size"));
assert.equal(new Set(eu).size,eu.length);
for(const system of ["US","UK"]){
  const choices=variantAttributeChoices("size",system,sizes);
  assert.ok(choices.includes("7")&&choices.includes("7.5")&&!choices.includes("42⅓"));
}
assert.ok(variantAttributeChoices("size","INT",sizes).includes("XXL"));
assert.ok(variantAttributeChoices("size","BAG",sizes).includes("One size"));
assert.ok(variantAttributeChoices("size","",sizes).includes("One size"));
const names=variantAttributeChoices("colour","",sizes);
assert.ok(names.includes("Navy Blue")&&names.includes("Forest green")&&names.includes("Red"));
assert.ok(!names.includes("Navy blue")&&!names.includes("#FF0000"));
assert.equal(suggestedColourSwatch("Navy Blue",sizes),"#243958");
assert.equal(suggestedColourSwatch("Black",sizes),"#222222");
assert.equal(suggestedColourSwatch("As pictured",sizes),"");
assert.equal(suggestedColourSwatch("Red",sizes),"#FF0000");
assert.equal(suggestedColourSwatch("Unknown shade",sizes),"");
assert.equal(suggestedColourSwatch("",sizes),"");

const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const component=read("../src/components/admin/products/admin-product-variants.tsx");
const variantCss=read("../src/components/admin/products/admin-product-variants.module.css");
const list=read("../src/components/admin/products/admin-product-list.tsx");
const css=read("../src/components/admin/products/admin-product-list.module.css");
const skeleton=read("../src/components/admin/products/admin-products-skeleton.tsx");
const controls=read("../src/components/admin/products/product-list-controls.tsx");
assert.match(component,/Colour name/);
assert.match(component,/function VariantValuePicker/);
assert.match(component,/kind="size" value=\{row.value\}/);
assert.match(component,/kind="colour" value=\{row.value\}/);
assert.match(component,/Custom \{kind\}…/);
assert.match(component,/customSelected&&/);
assert.match(component,/locked\|\|\(sharedSize\.shared&&sizeSystem===sharedSize\.system\)/);
assert.match(component,/className=\{styles\.fixedField\}.*readOnly/);
assert.match(component,/sizeSystems\.map/);
assert.match(component,/const sharedSize=sharedVariantSizeSystem/);
assert.match(component,/setSizeSystem\(system\);/);
assert.match(component,/suggestedColourSwatch\(name,inventory\.variants\)/);
assert.match(component,/const nextSystem=locked&&variant\?variant\.sizeSystem:hasSize\?sizeSystem\|\|null:null/);
assert.doesNotMatch(component,/disabled=\{locked\|\|Boolean\(!variant&&reference\)\}/);

assert.match(component,/<select id=\{id\+"-swatch"\}/);
assert.match(component,/No swatch/);
assert.match(component,/colourPresets\.map/);
assert.match(component,/Custom colour…/);
assert.match(component,/type="color"/);
// validColourSwatch is a function, not a RegExp. Cover all five UI call sites,
// including the legacy no-swatch fallback that previously crashed rendering.
assert.doesNotMatch(component,/\b(?:colourCode|validColourSwatch)\.test\s*\(/);
assert.match(component,/validColourSwatch\(value\)\?value:/);
assert.match(component,/!validColourSwatch\(hex\.trim\(\)\)/);
assert.match(component,/validColourSwatch\(hex\)\?hex:/);
assert.match(component,/variant\.colourHex\?\?\(validColourSwatch\(variant\.options\.colour\?\?""\)/);
assert.match(component,/key==="colour"&&validColourSwatch\(value\)/);
for(const [colour,expected] of [["Red",false],["#FF0000",true],["#008000",true],["",false]]) {
  assert.equal(validColourSwatch(colour),expected);
}
assert.match(component,/locked\|\|busy/);
assert.match(component,/!row\.value\.trim\(\)\?\{/); // don't overwrite explicit customer-facing names
assert.match(component,/const nextColour=locked&&variant\?variant\.colourHex:hasColour\?hex\.trim\(\)\|\|null:null/);
assert.match(component,/colourHex:nextColour,sizeSystem:nextSystem/);
assert.match(variantCss,/\.swatchArrow/);
assert.match(variantCss,/\.swatchPreview/);
assert.match(list,/productStockPresentation\(product\)/);
assert.match(list,/stock\.detail/);
assert.match(list,/role="table"/);
assert.match(list,/scope="col" role="columnheader"/);
assert.equal((list.match(/<td role="cell"/g)||[]).length,7);
assert.match(list,/className=\{styles\.actionCell\}/);
assert.doesNotMatch(list,/nmad-product-table-scroll/);
assert.match(list,/import styles from "\.\/admin-product-list\.module\.css"/);
assert.match(skeleton,/import styles from "\.\/admin-product-list\.module\.css"/);
assert.match(css,/container: catalogue \/ inline-size/);
for(const breakpoint of [1000,650,420,360])assert.match(css,new RegExp("@container catalogue \\(max-width: "+breakpoint+"px\\)"));
assert.match(css,/\.table \.productRow \{ display:grid/);
assert.match(css,/grid-template-columns:minmax\(0,1fr\)/);
assert.doesNotMatch(css,/min-width:\s*[4-9][0-9]{2}px|overflow-x:\s*(auto|scroll)/);
assert.match(controls,/Low product or variant stock/);
assert.match(controls,/value="low_stock"/);
console.log("PASS: size-system inheritance, named size/colour choices, callable swatch validation, optional/custom swatches, variant stock labels, accessible responsive product cards, all management actions and shared content-only skeleton.");
