"use client";
import Link from "next/link";
import { useRef,useState,type FormEvent } from "react";
import { Archive,ArrowLeft,ArrowUpRight,CheckCircle2,CircleAlert,Eye,EyeOff,RefreshCw,RotateCcw } from "lucide-react";
import { changeProductStatus } from "@/lib/admin/products/product-publication-action";
import { nextProductStatus,publicationActions,publicationBlock,publicationChecks,publicationPricingIssueMessages,type Publication,type PublicationAction,type PublicationCheck } from "@/lib/admin/products/product-publication";
import styles from "./admin-product-publication.module.css";

const labels={draft:"Draft",active:"Active",archived:"Archived"};
const actions={
  publish:{label:"Publish product",description:"Make this product visible in your storefront. Customers can buy available stock.",Icon:Eye},
  unpublish:{label:"Unpublish product",description:"Hide this product from shoppers and return it to Draft. Existing orders stay in your records.",Icon:EyeOff},
  archive:{label:"Archive product",description:"Remove this product from your active catalogue without deleting its details, images, stock or order history.",Icon:Archive},
  restore:{label:"Restore to draft",description:"Return this archived product to Draft. It will remain hidden until you publish it separately.",Icon:RotateCcw},
};
const checklist:Record<PublicationCheck,{title:string;pass:string;fail:string;route:string;link:string}>={
  details:{title:"Product information",pass:"Name, description and product identifiers are present.",fail:"Complete the product name and description.",route:"edit",link:"Edit details"},
  category:{title:"Category visibility",pass:"Selected category and subcategory are active.",fail:"Choose an active category and subcategory, if applicable.",route:"edit",link:"Edit category"},
  image:{title:"Primary image",pass:"A supported primary image is registered.",fail:"Add a supported primary product image with a description.",route:"images",link:"Manage images"},
  pricing:{title:"Pricing and variants",pass:"Pricing and enabled variants meet the publishing requirements.",fail:"Check the selling price, stock mode and enabled variant combinations.",route:"variants",link:"Pricing & variants"},
};
export default function AdminProductPublication({initial}:{initial:Publication}){
  const [product,setProduct]=useState(initial);
  const [selected,setSelected]=useState<PublicationAction|null>(null);
  const [busy,setBusy]=useState(false);
  const [failure,setFailure]=useState<{message:string;reload?:boolean}|null>(null);
  const [notice,setNotice]=useState("");
  const dialog=useRef<HTMLDialogElement>(null);
  const cancelButton=useRef<HTMLButtonElement>(null);
  const statusHeading=useRef<HTMLHeadingElement>(null);
  const saving=useRef(false);
  const base="/admin/products/"+product.id;
  const readyCount=publicationChecks.filter(key=>product.checks[key]).length;
  const visible=product.status==="active"&&product.checks.category;
  const allowed=publicationActions.filter(action=>nextProductStatus(product.status,action)!==null);
  function open(action:PublicationAction){
    if(publicationBlock(product,action)||busy||failure?.reload)return;
    setNotice("");setFailure(null);setSelected(action);
    dialog.current?.showModal();cancelButton.current?.focus();
  }
  function close(){
    if(saving.current)return;
    dialog.current?.close();setSelected(null);
  }
  async function confirm(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!selected||saving.current||publicationBlock(product,selected)||failure?.reload)return;
    saving.current=true;setBusy(true);setFailure(null);
    try{
      const form=new FormData();
      form.set("productId",product.id);form.set("version",product.version);form.set("action",selected);
      const result=await changeProductStatus(form);
      if(!result.ok){setFailure({message:result.message,reload:result.reload});return;}
      setProduct(result.product);
      setNotice(selected==="publish"?"Product published successfully.":selected==="unpublish"?"Product moved to Draft.":selected==="archive"?"Product archived successfully.":"Product restored to Draft.");
      dialog.current?.close();setSelected(null);
      statusHeading.current?.focus({preventScroll:true});
    }catch{setFailure({message:"We could not confirm the change. Reload to check the current status.",reload:true});}
    finally{saving.current=false;setBusy(false);}
  }
  return <div className={styles.workspace}>
    <Link href="/admin/products" prefetch={false} className={styles.back}><ArrowLeft size={17} aria-hidden="true"/> All products</Link>
    <div className={styles.heading}><div><h1>Product visibility</h1><p>{product.name} · {product.sku}</p></div>
      <button type="button" className={styles.secondary} onClick={()=>window.location.reload()} disabled={busy}><RefreshCw size={16} aria-hidden="true"/> Refresh status</button>
    </div>
    {notice&&<div className={styles.notice} role="status"><CheckCircle2 size={20} aria-hidden="true"/>{notice}</div>}
    {failure?.reload&&!selected&&<div className={styles.warning} role="alert"><CircleAlert size={20} aria-hidden="true"/><span>{failure.message}</span><button type="button" className={styles.secondary} onClick={()=>window.location.reload()}>Reload page</button></div>}
    <section className={styles.statusPanel} aria-labelledby="publication-status">
      <div className={styles.statusHead}>
        <span className={styles.statusIcon}>{visible?<Eye size={26} aria-hidden="true"/>:<EyeOff size={26} aria-hidden="true"/>}</span>
        <div><span className={styles.eyebrow}>Current status</span><h2 id="publication-status" tabIndex={-1} ref={statusHeading}>{labels[product.status]}</h2>
          <p>{visible?"Visible in the storefront.":product.status==="active"?"Hidden because the selected category is inactive.":product.status==="archived"?"Archived and hidden from shoppers.":"Hidden from shoppers until you publish."}</p>
        </div>
        {visible&&<Link href={"/products/"+product.slug} prefetch={false} className={styles.secondary}>View in store <ArrowUpRight size={16} aria-hidden="true"/></Link>}
      </div>
      <dl className={styles.metrics}>
        <div><dt>Available stock</dt><dd>{product.available.toLocaleString("en-NG")}</dd></div>
        <div><dt>Reserved for checkout</dt><dd>{product.held.toLocaleString("en-NG")}</dd></div>
        <div><dt>Enabled variants</dt><dd>{product.hasVariants?product.activeVariants.toLocaleString("en-NG"):"Simple product"}</dd></div>
      </dl>
      {product.available===0&&<p className={styles.note}>This product can be published if ready, but unavailable stock cannot be purchased.</p>}
      {product.held>0&&<p className={styles.warning}><CircleAlert size={19} aria-hidden="true"/> Unpublishing and archiving are blocked while checkout reservations are active. Refresh after they finish or expire.</p>}
    </section>
    <div className={styles.columns}>
      <section className={styles.panel} aria-labelledby="readiness-heading">
        <div className={styles.sectionHead}><div><h2 id="readiness-heading">Publishing checklist</h2><p>Complete all four requirements before publishing.</p></div><span className={styles.progress}>{readyCount} of 4 ready</span></div>
        <ul className={styles.checklist}>{publicationChecks.map(key=>{
          const item=checklist[key],done=product.checks[key];
          return <li key={key}>
            <span className={done?styles.checkGood:styles.checkMissing}>{done?<CheckCircle2 size={22} aria-hidden="true"/>:<CircleAlert size={22} aria-hidden="true"/>}</span>
            <div><strong>{item.title}</strong>
              {!done&&key==="pricing"&&product.pricingIssues?.length?
                product.pricingIssues.map(issue=><p key={issue}>{publicationPricingIssueMessages[issue]}</p>):
                <p>{done?item.pass:item.fail}</p>}
              <span className={done?styles.readyText:styles.missingText}>{done?"Ready":"Needs attention"}</span>
            </div>
            <Link className={styles.checkLink} href={base+"/"+item.route} prefetch={false}>{item.link} <ArrowUpRight size={14} aria-hidden="true"/></Link>
          </li>;
        })}</ul>
        <p className={styles.note}>Preview the actual product photo before publishing; a remote image can still be unavailable.</p>
      </section>
      <section className={styles.panel} aria-labelledby="actions-heading">
        <div className={styles.sectionHead}><div><h2 id="actions-heading">Manage visibility</h2><p>Choose how this product appears in your store.</p></div></div>
        <div className={styles.actionList}>{allowed.map(action=>{
          const {label,description,Icon}=actions[action];const block=publicationBlock(product,action);
          return <div className={styles.actionCard} key={action}><div className={styles.actionTitle}><Icon size={20} aria-hidden="true"/><strong>{label}</strong></div><p>{description}</p>
            {block&&<p className={styles.block}>{block}</p>}
            <button type="button" className={action==="publish"?styles.primary:action==="archive"?styles.danger:styles.secondary} disabled={busy||Boolean(block)||Boolean(failure?.reload||selected)} onClick={()=>open(action)}>{label}</button>
          </div>;
        })}</div>
        <p className={styles.note}>Visibility changes preserve SKUs, inventory, images and order history. Every change is recorded in the administrator audit log.</p>
      </section>
    </div>
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="publication-confirm-title" onCancel={event=>{if(saving.current)event.preventDefault();}} onClose={()=>setSelected(null)}>
      <form onSubmit={confirm} aria-busy={busy}>
        <h2 id="publication-confirm-title">{selected?actions[selected].label:"Change visibility"}?</h2>
        {selected&&<><p><strong>{product.name}</strong></p><p>{actions[selected].description}</p>
          {selected==="publish"&&product.available===0&&<p className={styles.warning}>There is no stock available for purchase.</p>}
        </>}
        {failure&&<div className={styles.warning} role="alert"><CircleAlert size={19} aria-hidden="true"/>{failure.message}</div>}
        <div className={styles.dialogActions}>
          <button ref={cancelButton} type="button" className={styles.secondary} onClick={close} disabled={busy}>Cancel</button>
          {failure?.reload?<button type="button" className={styles.primary} onClick={()=>window.location.reload()}>Reload page</button>:<button type="submit" className={selected==="archive"?styles.danger:styles.primary} disabled={busy||!selected}>{busy?"Saving…":selected?actions[selected].label:"Confirm"}</button>}
        </div>
      </form>
    </dialog>
  </div>;
}
