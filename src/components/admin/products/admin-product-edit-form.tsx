"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { ArrowLeft, CheckCircle2, CircleAlert, Images, Save } from "lucide-react";
import { editProduct } from "@/lib/admin/products/product-edit-action";
import { initialProductEditState, type EditableProduct } from "@/lib/admin/products/product-edit";
import { makeProductSlug, type ProductDraftErrors, type ProductInfoField, type ProductFormOptions } from "@/lib/admin/products/product-create";

const statusLabels = {draft:"Draft",active:"Active",archived:"Archived"};

function Field({name,label,required,hint,errors,children}: {
  name: ProductInfoField; label: string; required?: boolean; hint?: string; errors: ProductDraftErrors; children: ReactNode;
}) {
  return <div className="nmad-create-field">
    <label htmlFor={"edit-"+name}>{label}{required && <span className="nmad-create-required" aria-hidden="true"> *</span>}</label>
    {children}
    {hint && <p id={"edit-"+name+"-hint"} className="nmad-create-hint">{hint}</p>}
    {errors[name] && <p id={"edit-"+name+"-error"} className="nmad-create-field-error">{errors[name]}</p>}
  </div>;
}

export default function AdminProductEditForm({product:loadedProduct,options}: {product:EditableProduct; options:ProductFormOptions}) {
  // Keep the original version paired with the original fields even if the server
  // refreshes the route during an action. Reopen the page to obtain a new version.
  const [product] = useState(loadedProduct);
  const [fields,setFields] = useState({...product.fields});
  const [state,action,pending] = useActionState(editProduct,initialProductEditState);
  const summaryRef = useRef<HTMLDivElement>(null);
  const errors: ProductDraftErrors = state.status === "error" ? state.errors : {};
  const subcategories = options.subcategories.filter(item => item.categoryId === fields.category);
  const categoryUnavailable = !options.categories.some(item => item.id === fields.category);
  const subcategoryUnavailable = Boolean(fields.subcategory && !subcategories.some(item => item.id === fields.subcategory));
  const conflict = state.status === "error" && state.conflict;
  const changed = Object.keys(fields).some(key => fields[key as ProductInfoField] !== product.fields[key as ProductInfoField]);

  useEffect(() => {
    if (state.status !== "idle") summaryRef.current?.focus();
  },[state]);

  function update(name:ProductInfoField,value:string) {
    setFields(previous => name === "category" ? {...previous,category:value,subcategory:""} : {...previous,[name]:value});
  }
  function field(name:ProductInfoField,hint=false) {
    const describedBy = [hint ? "edit-"+name+"-hint" : "", errors[name] ? "edit-"+name+"-error" : ""].filter(Boolean).join(" ");
    return {id:"edit-"+name,name,value:fields[name],
      onChange:(event:ChangeEvent<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>)=>update(name,event.target.value),
      "aria-invalid":Boolean(errors[name]),"aria-describedby":describedBy||undefined};
  }

  return <>
    <div className="nmad-page-heading nmad-create-heading">
      <div><Link href="/admin/products" prefetch={false} className="nmad-create-back"><ArrowLeft size={16} aria-hidden="true"/> All products</Link>
        <h1>Edit product</h1><p>{state.status === "success" ? state.product.name : product.fields.name}</p></div>
      <div className="nmad-edit-status"><span className={"nmad-product-state state-"+product.status}>{statusLabels[product.status]}</span>
        {!pending&&(!changed||state.status==="success")&&<Link href={"/admin/products/"+product.id+"/publication"} prefetch={false} className="nmad-product-secondary">Manage visibility</Link>}
        {state.status==="success"&&<Link href={"/admin/products/"+product.id+"/images"} prefetch={false} className="nmad-product-secondary"><Images size={16} aria-hidden="true"/> Manage images</Link>}</div>
    </div>
    {state.status === "success" ? <section className="nmad-panel nmad-create-success" ref={summaryRef} tabIndex={-1} aria-labelledby="product-edited-title">
      <span className="nmad-create-success-icon"><CheckCircle2 size={34} aria-hidden="true"/></span>
      <h2 id="product-edited-title">Product details updated</h2>
      <p>Your changes to <strong>{state.product.name}</strong> have been saved. Product status and stock have not changed.</p>
      <div className="nmad-create-actions"><Link href="/admin/products" prefetch={false} className="nmad-primary-btn">Back to products</Link></div>
    </section> : <form action={action} className="nmad-create-form" aria-busy={pending}>
      <input type="hidden" name="productId" value={product.id}/>
      <input type="hidden" name="version" value={product.version}/>
      <p className="nmad-create-required-note">Fields marked * are required.</p>
      {state.status === "error" && <div ref={summaryRef} tabIndex={-1} role="alert" className="nmad-create-error-summary">
        <CircleAlert size={21} aria-hidden="true"/><div><strong>Changes not saved</strong><p>{state.message}</p></div>
      </div>}
      <fieldset disabled={pending||Boolean(conflict)} className="nmad-create-fieldset">
        <section className="nmad-panel nmad-create-panel" aria-labelledby="edit-details-heading">
          <div className="nmad-panel-header"><div><h2 id="edit-details-heading">Product details</h2><p>Update the product information shown to shoppers.</p></div></div>
          <div className="nmad-create-fields">
            <Field name="name" label="Product name" required errors={errors}>
              <input {...field("name")} required minLength={2} maxLength={200}/>
            </Field>
            <div className="nmad-create-row">
              <Field name="sku" label="Product code (SKU)" errors={errors} hint="This code stays the same, even when the product name changes.">
                <input id="edit-sku" value={product.fields.sku} readOnly aria-describedby="edit-sku-hint"/>
              </Field>
              <Field name="slug" label="Product web address" required errors={errors} hint="Changing the name does not change this address. Use name to update it deliberately.">
                <div className="nmad-create-slug">
                  <input {...field("slug",true)} required maxLength={180} spellCheck={false} autoCapitalize="none"/>
                  <button type="button" className="nmad-create-use-name" onClick={()=>update("slug",makeProductSlug(fields.name))}>Use name</button>
                </div>
              </Field>
            </div>
            {product.status === "active" && fields.slug.trim().toLowerCase() !== product.fields.slug &&
              <p className="nmad-edit-warning" role="status">Changing the web address of an active product will change its storefront link. Previously shared links may stop working.</p>}
            <Field name="shortDescription" label="Short description (optional)" errors={errors}>
              <textarea {...field("shortDescription")} rows={2} maxLength={300}/>
            </Field>
            <Field name="description" label="Full description" required errors={errors}>
              <textarea {...field("description")} required rows={5} maxLength={5000}/>
            </Field>
          </div>
        </section>
        <section className="nmad-panel nmad-create-panel" aria-labelledby="edit-organization-heading">
          <div className="nmad-panel-header"><div><h2 id="edit-organization-heading">Category and brand</h2><p>Choose where this product belongs in your catalogue.</p></div></div>
          <div className="nmad-create-fields">
            {(categoryUnavailable||subcategoryUnavailable) && <p className="nmad-edit-warning" role="status">A previously selected category or subcategory is no longer available. Choose an available category and subcategory, or remove the subcategory.</p>}
            <div className="nmad-create-row">
              <Field name="category" label="Category" required errors={errors}>
                <select {...field("category")} required>
                  {categoryUnavailable && <option value={fields.category}>Current category (unavailable)</option>}
                  {options.categories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
              </Field>
              <Field name="subcategory" label="Subcategory (optional)" errors={errors}>
                <select {...field("subcategory")}>
                  <option value="">No subcategory</option>
                  {subcategoryUnavailable && <option value={fields.subcategory}>Current subcategory (unavailable)</option>}
                  {subcategories.map(subcategory=><option key={subcategory.id} value={subcategory.id}>{subcategory.name}</option>)}
                </select>
              </Field>
            </div>
            <Field name="brand" label="Brand (optional)" errors={errors} hint="Choose a suggested brand or enter a new name.">
              <input {...field("brand",true)} maxLength={100} list="edit-brand-suggestions"/>
              <datalist id="edit-brand-suggestions">{options.brands.map(brand=><option key={brand} value={brand}/>)}</datalist>
            </Field>
          </div>
        </section>
      </fieldset>
      <div className="nmad-panel nmad-create-save-bar">
        <div><strong>Save product details</strong><p>{product.status === "active" ? "Changes to active products may appear in the storefront immediately." : "The product will keep its current status."} Prices, stock, images and options are not changed here.</p></div>
        <div className="nmad-create-actions">
          {pending ? <button type="button" disabled className="nmad-product-secondary">Cancel</button> :
            <Link href="/admin/products" prefetch={false} className="nmad-product-secondary">{conflict ? "Back to products" : "Cancel"}</Link>}
          <button type="submit" className="nmad-primary-btn" disabled={pending||Boolean(conflict)||!changed||categoryUnavailable||subcategoryUnavailable} aria-busy={pending}>
            <Save size={17} aria-hidden="true"/>{pending ? "Saving changes" : "Save changes"}
          </button>
        </div>
      </div>
    </form>}
  </>;
}
