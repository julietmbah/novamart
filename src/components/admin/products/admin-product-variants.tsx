"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowUpRight, Barcode, Bell, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Clock3, Layers, Lock, Package, Pencil, Plus, Save, Tag, X } from "lucide-react";
import { nairaInput, parseInventory, sizeSystems, type Inventory, type Variant } from "@/lib/admin/products/product-variants";
import { formatProductMoney as money } from "@/lib/admin/products/products";
import { colourPresets, colourSwatchSelection, validColourSwatch, sizeSystemLabel, sharedVariantSizeSystem, suggestedColourSwatch, variantAttributeChoices } from "@/lib/admin/products/product-presentation";
import { variantPage, variantPageSizes, type VariantPageSize } from "@/lib/admin/products/variant-pagination";
import styles from "./admin-product-variants.module.css";

const avail = (stock: number, held: number) => Math.max(0, stock - held);
const read = (form: FormData, name: string) => String(form.get(name) ?? "");
const integer = (n: number) => n.toLocaleString("en-NG");
const label = (key: string) => key.replaceAll("_", " ").replace(/^./, s => s.toUpperCase());
const optionTypes = ["colour", "size", "material", "storage", "style", "pattern", "length", "scent", "flavour"] as const;
const examples: Record<string, string> = {colour:"Red",size:"Medium",material:"Cotton",storage:"128 GB",style:"Classic",pattern:"Floral",length:"120 cm",scent:"Vanilla",flavour:"Chocolate"};
const statusLabels = {draft:"Draft",active:"Active",archived:"Archived"};
type SaveCommand = (command: Record<string, unknown>) => Promise<boolean>;

function PriceFields({price,compare,stock,held,stockLocked=false}: {price:number;compare:number|null;stock:number;held:number;stockLocked?:boolean}) {
  const id = useId();
  return <div className={styles.fields}>
    <div className={styles.field}><label htmlFor={id+"-price"}>Selling price (₦)</label><input id={id+"-price"} name="price" inputMode="decimal" required defaultValue={nairaInput(price)} maxLength={11} placeholder="25000.00"/><small>The amount a customer pays.</small></div>
    <div className={styles.field}><label htmlFor={id+"-compare"}>Original price (₦) <span>Optional</span></label><input id={id+"-compare"} name="compareAtPrice" inputMode="decimal" defaultValue={nairaInput(compare)} maxLength={11} placeholder="30000.00"/><small>Use a higher price to display a discount.</small></div>
    <div className={styles.field}><label htmlFor={id+"-stock"}>Stock on hand</label><input id={id+"-stock"} name="stock" inputMode="numeric" type="number" min={held} step={1} max={2147483647} required readOnly={stockLocked} defaultValue={stock}/><small>{stockLocked?"Existing stock transfers into this option.":held?integer(held)+" reserved for checkout.":"Physical units you have in stock."}</small></div>
  </div>;
}

function Pricing({inventory,busy,onSave}: {inventory:Inventory;busy:boolean;onSave:SaveCommand}) {
  const id=useId();
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form=new FormData(event.currentTarget);
    void onSave({action:"pricing",threshold:read(form,"threshold"),price:inventory.hasVariants?null:read(form,"price"),
      compareAtPrice:inventory.hasVariants?null:read(form,"compareAtPrice"),stock:inventory.hasVariants?null:read(form,"stock")});
  }
  return <form className={styles.panel} onSubmit={submit}>
    <div className={styles.panelHead}><span className={styles.sectionIcon}>{inventory.hasVariants?<Bell size={20} aria-hidden="true"/>:<Tag size={20} aria-hidden="true"/>}</span><div><h2>{inventory.hasVariants?"Low-stock alerts":"Price and inventory"}</h2><p>{inventory.hasVariants?"Set when an individual variant should be marked low in stock.":"Manage the selling price and available quantity for this product."}</p></div></div>
    <fieldset disabled={busy} className={styles.fieldset}>
      {!inventory.hasVariants&&<PriceFields price={inventory.price} compare={inventory.compareAtPrice} stock={inventory.stock} held={inventory.baseHeld}/>}
      <div className={styles.thresholdRow}>
        <div className={styles.field}><label htmlFor={id}>Low-stock threshold (units)</label><input id={id} name="threshold" type="number" inputMode="numeric" min={0} max={2147483647} step={1} required defaultValue={inventory.threshold}/><small>Flag stock at or below this quantity.</small></div>
        <button type="submit" className={styles.primary} disabled={busy}><Save size={17} aria-hidden="true"/> Save {inventory.hasVariants?"threshold":"pricing"}</button>
      </div>
    </fieldset>
  </form>;
}

type OptionRow = {key:string;value:string;id:number;custom:boolean};

/** Native select for common values, plus an explicit custom-entry option. */
function VariantValuePicker({id,kind,value,choices,locked,onChange,onChoose}: {
  id:string;kind:"size"|"colour";value:string;choices:string[];locked:boolean;
  onChange:(value:string)=>void;onChoose:(value:string)=>void;
}) {
  const [custom,setCustom]=useState(()=>Boolean(value)&&!choices.includes(value));
  const customSelected=custom||(Boolean(value)&&!choices.includes(value));
  const name=kind==="size"?"Size":"Colour";
  return <div className={styles.field}>
    <label htmlFor={id}>{kind==="size"?"Size value":"Colour name"}</label>
    {locked?<input id={id} value={value} readOnly/>:<>
      <select id={id} required value={customSelected?"custom":value?"choice:"+value:""} aria-describedby={id+"-help"}
        onChange={e=>{
          const selected=e.target.value;
          if(selected==="custom"){setCustom(true);onChoose("");}
          else {setCustom(false);onChoose(selected.startsWith("choice:")?selected.slice(7):"");}
        }}>
        <option value="">Select {kind==="size"?"a size":"a colour"}</option>
        {choices.map(choice=><option key={choice} value={"choice:"+choice}>{choice}</option>)}
        <option value="custom">Custom {kind}…</option>
      </select>
      {customSelected&&<><label htmlFor={id+"-custom"}>Custom {kind}</label><input id={id+"-custom"} required value={value} maxLength={80}
        placeholder={kind==="size"?"e.g. 42⅓ or One size":"e.g. Forest green"} onChange={e=>onChange(e.target.value)}/></>}
    </>}
    <small id={id+"-help"}>{locked?"This "+name.toLowerCase()+" is part of the saved variant identity.":kind==="size"?"Choose an available size or enter the exact supplier size.":"Choose the name customers will see, or enter a custom colour."}</small>
  </div>;
}

function VariantEditor({inventory,variant,busy,onSave,onCancel}: {inventory:Inventory;variant:Variant|null;busy:boolean;onSave:SaveCommand;onCancel:()=>void}) {
  const id=useId();
  const reference=inventory.variants.find(v=>v.active);
  const initial=variant?Object.entries(variant.options):reference?Object.keys(reference.options).map(k=>[k,""]):[["colour",""]];
  const [rows,setRows]=useState<OptionRow[]>(()=>initial.map(([key,value],i)=>({key,value,id:i,custom:!optionTypes.some(type=>type===key)})));
  const next=useRef(initial.length);
  const [hex,setHex]=useState(variant?.colourHex??"");
  const [customSwatch,setCustomSwatch]=useState(()=>colourSwatchSelection(variant?.colourHex??"")==="custom");
  const [sizeSystem,setSizeSystem]=useState(variant?(variant.sizeSystem??""):(reference?.sizeSystem??""));
  const [error,setError]=useState("");
  const formRef=useRef<HTMLFormElement>(null);
  useEffect(()=>{formRef.current?.focus({preventScroll:true});formRef.current?.scrollIntoView({block:"start",behavior:"instant"});},[]);
  const locked=variant?.identityLocked??false;
  const converting=!inventory.hasVariants;
  const dimensionsLocked=Boolean(!variant&&reference)||locked;
  const sharedSize=sharedVariantSizeSystem(inventory.variants,variant?.id??null);
  const sizeSystemLocked=locked||(sharedSize.shared&&sizeSystem===sharedSize.system);
  const sizeChoices=variantAttributeChoices("size",sizeSystem,inventory.variants);
  const colourChoices=variantAttributeChoices("colour","",inventory.variants);
  const hasColour=rows.some(row=>row.key.trim().toLowerCase()==="colour");
  const hasSize=rows.some(row=>row.key.trim().toLowerCase()==="size");
  const update=(rowId:number,change:Partial<OptionRow>)=>setRows(prev=>prev.map(row=>row.id===rowId?{...row,...change}:row));
  function changeSizeSystem(system:string) {
    if(system===sizeSystem)return;
    setSizeSystem(system);
    // The same number in a different system does not mean the same physical size.
    setRows(previous=>previous.map(row=>row.key.trim().toLowerCase()==="size"?{...row,value:""}:row));
  }
  function chooseColourName(rowId:number,name:string) {
    update(rowId,{value:name});
    const shade=suggestedColourSwatch(name,inventory.variants);
    setHex(shade);
    setCustomSwatch(colourSwatchSelection(shade)==="custom");
  }
  function selectSwatch(selection:string) {
    if(selection==="custom"){
      setCustomSwatch(true);
      setHex(value=>validColourSwatch(value)?value:"#64748B");
      return;
    }
    setCustomSwatch(false);
    const preset=colourPresets.find(colour=>colour.hex===selection);
    setHex(preset?.hex??"");
    if(preset) setRows(previous=>previous.map(row=>row.key.trim().toLowerCase()==="colour"&&!row.value.trim()?{...row,value:preset.name}:row));
  }
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const form=new FormData(event.currentTarget);
    const keys=rows.map(row=>row.key.trim().toLowerCase());
    if(new Set(keys).size!==keys.length||keys.some(key=>!/^[a-z][a-z0-9_]{0,29}$/.test(key))){setError("Use a different option type for each detail. Custom names can use letters, numbers and underscores.");return;}
    const opts=locked&&variant?variant.options:Object.fromEntries(rows.map((row,i)=>[keys[i],row.value.trim()]));
    if(!locked&&Object.values(opts).some(value=>!value.trim())){setError("Choose or enter a value for every variant attribute.");return;}
    const enabling=converting||form.has("active");
    const nextColour=locked&&variant?variant.colourHex:hasColour?hex.trim()||null:null;
    const nextSystem=locked&&variant?variant.sizeSystem:hasSize?sizeSystem||null:null;
    const identityChanged=!variant||nextColour!==variant.colourHex||nextSystem!==variant.sizeSystem||
      Object.keys(opts).length!==Object.keys(variant.options).length||
      Object.entries(opts).some(([key,value])=>variant?.options[key]!==value);
    if(!locked&&hasSize&&sharedSize.shared&&sizeSystem!==sharedSize.system&&enabling&&(identityChanged||!variant?.active)){setError("Use "+sizeSystemLabel(sharedSize.system)+" to match the other enabled variants.");return;}
    if(!locked&&opts.colour&&/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(opts.colour)&&opts.colour!==variant?.options.colour){setError("Enter a colour name such as Red or Black. Choose the matching visual swatch below.");return;}
    if(!locked&&hasColour&&hex.trim()&&!validColourSwatch(hex.trim())){setError("Choose a valid visual swatch, or select No swatch.");return;}
    await onSave({action:"variant",variantId:variant?.id??null,options:opts,
      colourHex:nextColour,sizeSystem:nextSystem,
      price:read(form,"price"),compareAtPrice:read(form,"compareAtPrice"),stock:read(form,"stock"),
      active:converting||form.has("active"),convert:converting&&form.has("convert")});
  }
  return <form ref={formRef} tabIndex={-1} className={styles.editor} onSubmit={submit} aria-labelledby={id+"-heading"}>
    <div className={styles.editorHead}>
      <div><h2 id={id+"-heading"}>{variant?"Edit variant":converting?"Create your first variant":"Add a variant"}</h2><p>{variant?"Update this combination without changing its SKU.":"Set the choices, pricing and stock for one version of this product."}</p></div>
      <button className={styles.iconButton} onClick={onCancel} type="button" disabled={busy} aria-label="Close variant editor"><X size={21} aria-hidden="true"/></button>
    </div>
    {converting&&<div className={styles.info}><CircleAlert size={19} aria-hidden="true"/><div><strong>Transfer {integer(inventory.stock)} existing units</strong><p>The first variant keeps the existing stock. You can divide the quantity between variants afterwards. The product stays a draft; conversion back is not available yet.</p></div></div>}
    {locked&&<div className={styles.info}><CircleAlert size={19} aria-hidden="true"/><div><strong>Variant details are locked</strong><p>This variant is published, archived or has order history. Prices, stock and availability can still be updated.</p></div></div>}
    <fieldset className={styles.fieldset} disabled={busy}>
      <div className={styles.editorSection}>
        <div className={styles.skuLine}><Barcode size={19} aria-hidden="true"/><div><span>Product code (SKU)</span><strong>{variant?.sku??"Assigned automatically when saved"}</strong></div></div>
        <div className={styles.sectionHeading}><div><h3>Variant details</h3><p>Choose the attributes that distinguish this variant.</p></div>{!dimensionsLocked&&rows.length<6&&<button className={styles.secondary} type="button" onClick={()=>{const row:OptionRow={id:next.current++,key:"",value:"",custom:false};setRows(prev=>[...prev,row]);}}><Plus size={16} aria-hidden="true"/> Add attribute</button>}</div>
        {hasSize&&<div className={styles.systemField}>
          <div className={styles.field}>
            <label htmlFor={id+"-size"}>Size system{sizeSystemLocked?<span>Fixed</span>:<span>Optional</span>}</label>
            {sizeSystemLocked?
              <div className={styles.fixedField}><input id={id+"-size"} value={sizeSystemLabel(sizeSystem)} readOnly aria-describedby={id+"-size-help"}/><Lock size={16} aria-hidden="true"/></div>:
              <select id={id+"-size"} value={sizeSystem} aria-describedby={id+"-size-help"} onChange={e=>changeSizeSystem(e.target.value)}>
                {sharedSize.shared?<><option value={sizeSystem}>{sizeSystemLabel(sizeSystem)} (current)</option><option value={sharedSize.system}>{sizeSystemLabel(sharedSize.system)} (product system)</option></>:<>
                  <option value="">Not applicable</option>{sizeSystems.map(system=><option key={system} value={system}>{sizeSystemLabel(system)}</option>)}
                </>}
              </select>}
            <small id={id+"-size-help"}>{locked?"This variant identity is locked.":sharedSize.shared?"Other enabled variants use "+sizeSystemLabel(sharedSize.system)+". Keep the same system for all enabled variants of this product.":"Choose the supplier's sizing system before selecting a size. Sizes are not converted automatically."}</small>
          </div>
        </div>}
        <div className={styles.attributes}>{rows.map((row,index)=><div className={styles.attribute} key={row.id}>
          <div className={styles.field}>
            <label htmlFor={id+"-key-"+row.id}>Attribute {index+1}</label>
            {dimensionsLocked?<input id={id+"-key-"+row.id} value={label(row.key)} readOnly/>:
              <><select id={id+"-key-"+row.id} value={row.custom?"custom":row.key} required onChange={e=>{const key=e.target.value;update(row.id,{custom:key==="custom",key:key==="custom"?"":key,value:""});}}>
                <option value="">Select attribute</option>{optionTypes.map(type=><option value={type} key={type}>{label(type)}</option>)}<option value="custom">Other (custom)</option>
              </select>{row.custom&&<input aria-label="Custom attribute name" value={row.key} required maxLength={30} placeholder="e.g. finish" onChange={e=>update(row.id,{key:e.target.value})}/>}</>}
          </div>
          {row.key.trim().toLowerCase()==="size"?
            <VariantValuePicker key={row.id+"-size-"+sizeSystem} id={id+"-value-"+row.id} kind="size" value={row.value}
              choices={sizeChoices} locked={locked} onChange={value=>update(row.id,{value})} onChoose={value=>update(row.id,{value})}/>:
            row.key.trim().toLowerCase()==="colour"?
            <VariantValuePicker key={row.id+"-colour"} id={id+"-value-"+row.id} kind="colour" value={row.value}
              choices={colourChoices} locked={locked} onChange={value=>update(row.id,{value})} onChoose={value=>chooseColourName(row.id,value)}/>:
            <div className={styles.field}><label htmlFor={id+"-value-"+row.id}>{row.key?label(row.key)+" value":"Value"}</label><input id={id+"-value-"+row.id} value={row.value} required maxLength={80} readOnly={locked} placeholder={examples[row.key]??"Enter value"} onChange={e=>update(row.id,{value:e.target.value})}/></div>}
          {!dimensionsLocked&&rows.length>1&&<button className={styles.iconButton} type="button" aria-label={"Remove attribute "+(index+1)} onClick={()=>setRows(prev=>prev.filter(r=>r.id!==row.id))}><X size={18} aria-hidden="true"/></button>}
        </div>)}</div>
        {hasColour&&<div className={styles.systemField}>
          <div className={styles.field}>
            <label htmlFor={id+"-swatch"}>Colour swatch <span>Optional</span></label>
            <div className={styles.swatchSelect}>
              <span className={styles.swatchPreview} aria-hidden="true" style={hex?{backgroundColor:hex}:undefined}>{!hex&&<X size={15}/>}</span>
              <select id={id+"-swatch"} aria-describedby={id+"-swatch-help"} value={customSwatch?"custom":colourSwatchSelection(hex)} disabled={locked||busy} onChange={e=>selectSwatch(e.target.value)}>
                <option value="">No swatch</option>
                {colourPresets.map(colour=><option key={colour.hex} value={colour.hex}>{colour.name}</option>)}
                <option value="custom">Custom colour…</option>
              </select>
              <ChevronDown className={styles.swatchArrow} size={17} aria-hidden="true"/>
            </div>
            {customSwatch&&<label className={styles.customSwatch} htmlFor={id+"-custom-colour"}><input id={id+"-custom-colour"} type="color" value={validColourSwatch(hex)?hex:"#64748B"} disabled={locked||busy} onChange={e=>setHex(e.target.value.toUpperCase())}/><span>Choose custom colour</span><ChevronDown size={17} aria-hidden="true"/></label>}
            <small id={id+"-swatch-help"}>The small coloured square customers see. A named colour suggests a swatch; you can change it or select No swatch.</small>
          </div>
        </div>}
      </div>
      <div className={styles.editorSection}><div className={styles.sectionHeading}><div><h3>Price and stock</h3><p>Each variant can have its own selling price and quantity.</p></div></div>
        <PriceFields price={variant?.price??reference?.price??inventory.price} compare={variant?variant.compareAtPrice:reference?reference.compareAtPrice:inventory.compareAtPrice} stock={variant?.stock??(converting?inventory.stock:0)} held={variant?.held??0} stockLocked={converting}/>
        {!converting&&<label className={styles.check}><input type="checkbox" name="active" defaultChecked={variant?.active??true}/><span><strong>Enable this variant</strong><small>Customers can select enabled variants when the product is published.</small></span></label>}
        {converting&&<label className={styles.check}><input type="checkbox" name="convert" required/><span><strong>Confirm stock transfer</strong><small>Move all {integer(inventory.stock)} existing units to the first variant.</small></span></label>}
      </div>
      {error&&<div className={styles.error} role="alert"><CircleAlert size={18} aria-hidden="true"/>{error}</div>}
      <div className={styles.editorActions}><button type="button" className={styles.secondary} onClick={onCancel} disabled={busy}>Cancel</button><button type="submit" className={styles.primary} disabled={busy}><Save size={17} aria-hidden="true"/>{busy?"Saving":variant?"Save variant":"Create variant"}</button></div>
    </fieldset>
  </form>;
}

function VariantCard({variant,threshold,busy,onEdit}: {variant:Variant;threshold:number;busy:boolean;onEdit:()=>void}) {
  const available=avail(variant.stock,variant.held);
  const shade=variant.colourHex??(validColourSwatch(variant.options.colour??"")?variant.options.colour:null);
  const descriptors=Object.entries(variant.options).map(([key,value])=>key==="colour"&&validColourSwatch(value)?"Colour: "+value:label(key)+": "+value);
  return <article className={styles.variantCard}>
    <div className={styles.variantIdentity}>
      <span className={styles.variantMark}>{shade?<span className={styles.swatch} style={{backgroundColor:shade}}/>:<Layers size={21} aria-hidden="true"/>}</span>
      <div><h3>{descriptors.join(" · ")}</h3><span className={styles.variantSku}>{variant.sku}</span></div>
    </div>
    <div className={styles.variantPrice}><span>Selling price</span><strong>{money(variant.price)}</strong>{variant.compareAtPrice!==null&&<del>{money(variant.compareAtPrice)}</del>}</div>
    <dl className={styles.variantStock}>
      <div><dt>On hand</dt><dd>{integer(variant.stock)}</dd></div>
      <div><dt>Reserved</dt><dd>{integer(variant.held)}</dd></div>
      <div><dt>Available</dt><dd className={variant.active&&available<=threshold?styles.low:styles.good}>{integer(available)}</dd></div>
    </dl>
    <div className={styles.variantAction}>
      <span className={variant.active?styles.enabled:styles.disabled}>{variant.active?"Enabled":"Disabled"}</span>
      {variant.active&&available<=threshold&&<span className={styles.stockAlert}>{available===0?"Out of stock":"Low stock"}</span>}
      <button className={styles.secondary} type="button" disabled={busy} onClick={onEdit} aria-label={"Edit variant "+variant.sku}><Pencil size={16} aria-hidden="true"/> Edit variant</button>
    </div>
  </article>;
}

export default function AdminProductVariants({initial}: {initial:Inventory}) {
  const [inventory,setInventory]=useState(initial);
  const [editing,setEditing]=useState<string|null>(null);
  const [page,setPage]=useState(1);
  const [pageSize,setPageSize]=useState<VariantPageSize>(10);
  const listHeading=useRef<HTMLHeadingElement>(null);
  const pageInfo=variantPage(inventory.variants.length,page,pageSize);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState<{success:boolean;message:string}|null>(null);
  const saving=useRef(false);
  const noticeRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(notice)noticeRef.current?.scrollIntoView({block:"nearest",behavior:"instant"});},[notice]);
  async function save(command:Record<string,unknown>) {
    if(saving.current)return false;
    saving.current=true;setBusy(true);setNotice(null);
    try {
      const response=await fetch("/api/admin/products/"+inventory.id+"/variants",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...command,version:inventory.version})});
      const result=await response.json();
      if(!response.ok){setNotice({success:false,message:typeof result.message==="string"?result.message:"Unable to save changes."});return false;}
      const updated=parseInventory(result.inventory,inventory.id);
      const target=editing==="new"?updated.variants.findIndex(v=>!inventory.variants.some(old=>old.id===v.id)):updated.variants.findIndex(v=>v.id===editing);
      setPage(variantPage(updated.variants.length,target>=0?Math.floor(target/pageSize)+1:pageInfo.page,pageSize).page);
      setInventory(updated);setEditing(null);setNotice({success:true,message:"Changes saved successfully."});return true;
    } catch {
      setNotice({success:false,message:"Unable to confirm the result. Reload this page before trying again."});return false;
    } finally {saving.current=false;setBusy(false);}
  }
  const active=inventory.variants.filter(v=>v.active);
  const units=inventory.hasVariants?active.reduce((sum,v)=>sum+avail(v.stock,v.held),0):avail(inventory.stock,inventory.baseHeld);
  const held=inventory.hasVariants?inventory.variants.reduce((sum,v)=>sum+v.held,0):inventory.baseHeld;
  const selected=inventory.variants.find(v=>v.id===editing);
  const activePrices=active.map(v=>v.price);
  const min=inventory.hasVariants?(activePrices.length?Math.min(...activePrices):null):inventory.price;
  const max=inventory.hasVariants?(activePrices.length?Math.max(...activePrices):null):inventory.price;
  const lowCount=inventory.hasVariants?active.filter(v=>avail(v.stock,v.held)<=inventory.threshold).length:units<=inventory.threshold?1:0;
  const open=(id:string)=>{setNotice(null);setEditing(id);};
  const changePage=(next:number)=> {
    setPage(variantPage(inventory.variants.length,next,pageSize).page);
    listHeading.current?.focus({preventScroll:true});
    listHeading.current?.scrollIntoView({block:"start",behavior:"instant"});
  };
  return <div className={styles.workspace}>
    <Link href="/admin/products" className={styles.back} prefetch={false}><ArrowLeft size={17} aria-hidden="true"/> All products</Link>
    <div className={styles.heading}>
      <div className={styles.headingMain}><h1>Pricing &amp; variants</h1><div className={styles.productLine}><strong>{inventory.name}</strong><span className={styles.headerSku}><Barcode size={15} aria-hidden="true"/> {inventory.sku}</span><span className={inventory.status==="active"?styles.enabled:styles.disabled}>{statusLabels[inventory.status]}</span></div></div>
      <Link href={"/admin/products/"+inventory.id+"/edit"} className={styles.secondary} prefetch={false}>Edit product details <ArrowUpRight size={16} aria-hidden="true"/></Link>
    </div>
    {notice&&<div ref={noticeRef} role={notice.success?"status":"alert"} className={notice.success?styles.success:styles.error}>{notice.success?<CheckCircle2 size={21} aria-hidden="true"/>:<CircleAlert size={21} aria-hidden="true"/>}<div>{notice.message}</div></div>}
    <div className={styles.summary}>
      <article className={styles.metric}><div className={styles.metricTop}><span>{inventory.hasVariants?"Price range":"Selling price"}</span><span className={styles.metricIcon}><Tag size={20} aria-hidden="true"/></span></div><strong className={styles.money}>{min===null?"—":money(min)}</strong>{max!==null&&max!==min?<small>to {money(max)}</small>:<small>{inventory.hasVariants?"Enabled variants":"Per unit"}</small>}</article>
      <article className={styles.metric}><div className={styles.metricTop}><span>Available stock</span><span className={styles.metricIcon}><Package size={20} aria-hidden="true"/></span></div><strong>{integer(units)}</strong><small>{lowCount?inventory.hasVariants?integer(lowCount)+(lowCount===1?" variant needs stock attention":" variants need stock attention"):"Stock alert":"Ready to sell when published"}</small></article>
      <article className={styles.metric}><div className={styles.metricTop}><span>Reserved</span><span className={styles.metricIcon}><Clock3 size={20} aria-hidden="true"/></span></div><strong>{integer(held)}</strong><small>Held for checkout</small></article>
      <article className={styles.metric}><div className={styles.metricTop}><span>Active variants</span><span className={styles.metricIcon}><Layers size={20} aria-hidden="true"/></span></div><strong>{inventory.hasVariants?integer(active.length):"—"}</strong><small>{inventory.hasVariants?"of "+integer(inventory.variants.length)+" total":"Simple product"}</small></article>
    </div>
    <Pricing key={inventory.version} inventory={inventory} busy={busy||editing!==null} onSave={save}/>
    <section className={styles.panel}>
      <div className={styles.panelTitle}><div className={styles.panelHead}><span className={styles.sectionIcon}><Layers size={20} aria-hidden="true"/></span><div><h2 id="variant-list-heading" ref={listHeading} tabIndex={-1} className={styles.listHeading}>Product variants</h2><p>{inventory.hasVariants?"Manage individual combinations with their own price and stock.":"Add choices when a product comes in different colours, sizes or styles."}</p></div></div>
        {((inventory.hasVariants&&inventory.variants.length<200)||inventory.canConvert)&&<button type="button" className={styles.primary} disabled={busy||editing!==null} onClick={()=>open("new")}><Plus size={19} aria-hidden="true"/> {inventory.hasVariants?"Add variant":"Create variants"}</button>}
      </div>
      {editing!==null&&(editing==="new"||selected)&&<VariantEditor key={editing+inventory.version} inventory={inventory} variant={selected??null} busy={busy} onSave={save} onCancel={()=>setEditing(null)}/>}
      {!inventory.hasVariants?<div className={styles.empty}><span className={styles.emptyIcon}><Layers size={28} aria-hidden="true"/></span><h3>This product has one price and stock count</h3><p>{inventory.canConvert?"Keep it simple, or create variants if customers need to choose an option.":"Only new drafts without order history can be converted to variants."}</p></div>:
        inventory.variants.length===0?<div className={styles.empty}><Layers size={24} aria-hidden="true"/><h3>No variants yet</h3><p>Add a variant to define its price and stock.</p></div>:
        <>
          <div className={styles.listToolbar}>
            <span>{integer(inventory.variants.length)} variants · {integer(active.length)} enabled</span>
            <label className={styles.pageSize}>Variants per page
              <select value={pageSize} disabled={busy||editing!==null} onChange={e=>{
                const next=variantPageSizes.find(size=>size===Number(e.target.value))??10;
                setPageSize(next);setPage(1);
              }}>{variantPageSizes.map(size=><option key={size} value={size}>{size}</option>)}</select>
            </label>
          </div>
          <div className={styles.variantList}>{inventory.variants.slice(pageInfo.offset,pageInfo.end).map(v=><VariantCard key={v.id} variant={v} threshold={inventory.threshold} busy={busy||editing!==null} onEdit={()=>open(v.id)}/>)}</div>
          <div className={styles.pagination}>
            <span role="status" aria-live="polite">Showing {integer(pageInfo.start)}–{integer(pageInfo.end)} of {integer(pageInfo.total)} variants</span>
            <nav aria-label="Variant pagination" className={styles.pageNav}>
              <button type="button" className={styles.secondary} onClick={()=>changePage(pageInfo.page-1)} disabled={busy||editing!==null||pageInfo.page<=1}><ChevronLeft size={16} aria-hidden="true"/> Previous</button>
              <span>Page {integer(pageInfo.page)} of {integer(pageInfo.pages)}</span>
              <button type="button" className={styles.secondary} onClick={()=>changePage(pageInfo.page+1)} disabled={busy||editing!==null||pageInfo.page>=pageInfo.pages}>Next <ChevronRight size={16} aria-hidden="true"/></button>
            </nav>
          </div>
        </>}
    </section>
  </div>;
}
