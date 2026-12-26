"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { ArrowLeft, CheckCircle2, CircleAlert, Images, Package, Plus, Save } from "lucide-react";
import { createProductDraft } from "@/lib/admin/products/product-create-action";
import { initialProductDraft, initialProductDraftState, makeProductSlug,
  type ProductDraftErrors, type ProductDraftField, type ProductFormOptions } from "@/lib/admin/products/product-create";

function Field({name, label, required, hint, errors, children}: {
  name: ProductDraftField; label: string; required?: boolean; hint?: string; errors: ProductDraftErrors; children: ReactNode;
}) {
  return <div className="nmad-create-field">
    <label htmlFor={"create-" + name}>{label}{required && <span className="nmad-create-required" aria-hidden="true"> *</span>}</label>
    {children}
    {hint && <p id={"create-" + name + "-hint"} className="nmad-create-hint">{hint}</p>}
    {errors[name] && <p id={"create-" + name + "-error"} className="nmad-create-field-error">{errors[name]}</p>}
  </div>;
}

function CreateDraftForm({options, onAnother}: {options: ProductFormOptions; onAnother: () => void}) {
  const [fields, setFields] = useState({...initialProductDraft});
  const [slugEdited, setSlugEdited] = useState(false);
  const [state, action, pending] = useActionState(createProductDraft, initialProductDraftState);
  const summaryRef = useRef<HTMLDivElement>(null);
  const errors: ProductDraftErrors = state.status === "error" ? state.errors : {};
  const subcategories = options.subcategories.filter(item => item.categoryId === fields.category);

  useEffect(() => {
    if (state.status === "error" || state.status === "success") summaryRef.current?.focus();
  }, [state]);

  function update(name: ProductDraftField, value: string) {
    setFields(previous => {
      if (name === "name") return {...previous, name: value, ...(!slugEdited ? {slug: makeProductSlug(value)} : {})};
      if (name === "category") return {...previous, category: value, subcategory: ""};
      return {...previous, [name]: value};
    });
  }
  function field(name: ProductDraftField, hint = false) {
    const describedBy = [hint ? "create-" + name + "-hint" : "", errors[name] ? "create-" + name + "-error" : ""].filter(Boolean).join(" ");
    return {
      id: "create-" + name, name, value: fields[name],
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        if (name === "slug") setSlugEdited(true);
        update(name, event.target.value);
      },
      "aria-invalid": Boolean(errors[name]), "aria-describedby": describedBy || undefined,
    };
  }

  if (state.status === "success") {
    return <section className="nmad-panel nmad-create-success" ref={summaryRef} tabIndex={-1} aria-labelledby="draft-created-title">
      <span className="nmad-create-success-icon"><CheckCircle2 size={34} aria-hidden="true"/></span>
      <h2 id="draft-created-title">Product saved as a draft</h2>
      <p><strong>{state.product.name}</strong> has been added. It will not appear in your online store until it is published.</p>
      <div className="nmad-create-saved-code"><Package size={18} aria-hidden="true"/> Product code: <strong>{state.product.sku}</strong></div>
      <div className="nmad-create-actions">
        <Link href={"/admin/products/"+state.product.id+"/images"} prefetch={false} className="nmad-primary-btn"><Images size={16} aria-hidden="true"/> Add images</Link>
        <Link href={"/admin/products/"+state.product.id+"/publication"} prefetch={false} className="nmad-product-secondary">Manage visibility</Link>
        <Link href="/admin/products?status=draft" prefetch={false} className="nmad-product-secondary">View drafts</Link>
        <button type="button" onClick={onAnother} className="nmad-product-secondary"><Plus size={16} aria-hidden="true"/> Add another product</button>
      </div>
    </section>;
  }

  return <form action={action} className="nmad-create-form" aria-busy={pending}>
    <p className="nmad-create-required-note">Fields marked * are required.</p>
    {state.status === "error" && <div ref={summaryRef} tabIndex={-1} role="alert" className="nmad-create-error-summary">
      <CircleAlert size={21} aria-hidden="true"/><div><strong>Product not saved</strong><p>{state.message}</p></div>
    </div>}
    <fieldset disabled={pending} className="nmad-create-fieldset">
      <section className="nmad-panel nmad-create-panel" aria-labelledby="create-details-heading">
        <div className="nmad-panel-header"><div><h2 id="create-details-heading">Product details</h2><p>Give your product a name and describe what you are selling.</p></div></div>
        <div className="nmad-create-fields">
          <Field name="name" label="Product name" required errors={errors}>
            <input {...field("name")} type="text" required maxLength={200} minLength={2} placeholder="e.g. Cotton crew neck T-shirt"/>
          </Field>
          <div className="nmad-create-row">
            <Field name="sku" label="Product code (SKU)" errors={errors} hint="NovaMart assigns a unique code when you save this draft.">
              <input id="create-sku" value="Generated automatically" readOnly aria-describedby="create-sku-hint"/>
            </Field>
            <Field name="slug" label="Product web address" required errors={errors} hint="Use lowercase letters, numbers and hyphens.">
              <div className="nmad-create-slug">
                <input {...field("slug",true)} required maxLength={180} spellCheck={false} autoCapitalize="none" placeholder="cotton-crew-neck-t-shirt"/>
                <button type="button" className="nmad-create-use-name" onClick={() => {
                  setSlugEdited(false); update("slug",makeProductSlug(fields.name));
                }}>Use name</button>
              </div>
            </Field>
          </div>
          <Field name="shortDescription" label="Short description (optional)" errors={errors}>
            <textarea {...field("shortDescription")} rows={2} maxLength={300} placeholder="A brief summary for shoppers"/>
          </Field>
          <Field name="description" label="Full description" required errors={errors} hint="Describe important features, materials and care instructions where relevant.">
            <textarea {...field("description",true)} required rows={5} maxLength={5000} placeholder="Tell shoppers more about this product"/>
          </Field>
        </div>
      </section>

      <section className="nmad-panel nmad-create-panel" aria-labelledby="create-organization-heading">
        <div className="nmad-panel-header"><div><h2 id="create-organization-heading">Category and brand</h2><p>Help shoppers find the product when it is published.</p></div></div>
        <div className="nmad-create-fields">
          <div className="nmad-create-row">
            <Field name="category" label="Category" required errors={errors}>
              <select {...field("category")} required><option value="">Choose a category</option>
                {options.categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
            </Field>
            <Field name="subcategory" label="Subcategory (optional)" errors={errors}>
              <select {...field("subcategory")} disabled={!fields.category}>
                <option value="">{fields.category ? "No subcategory" : "Choose a category first"}</option>
                {subcategories.map(subcategory => <option key={subcategory.id} value={subcategory.id}>{subcategory.name}</option>)}
              </select>
            </Field>
          </div>
          <Field name="brand" label="Brand (optional)" errors={errors} hint="Choose an existing brand or type a new name.">
            <input {...field("brand",true)} maxLength={100} list="create-brand-suggestions" placeholder="Enter a brand"/>
            <datalist id="create-brand-suggestions">{options.brands.map(brand => <option key={brand} value={brand}/>)}</datalist>
          </Field>
        </div>
      </section>

      <section className="nmad-panel nmad-create-panel" aria-labelledby="create-price-heading">
        <div className="nmad-panel-header"><div><h2 id="create-price-heading">Pricing</h2><p>Set the selling price in Nigerian naira (NGN).</p></div></div>
        <div className="nmad-create-row">
          <Field name="price" label="Selling price (₦)" required errors={errors}>
            <input {...field("price")} type="text" inputMode="decimal" required maxLength={11} placeholder="0.00"/>
          </Field>
          <Field name="compareAtPrice" label="Original price (optional, ₦)" errors={errors} hint="Add a higher original price if this product is discounted.">
            <input {...field("compareAtPrice",true)} type="text" inputMode="decimal" maxLength={11} placeholder="0.00"/>
          </Field>
        </div>
      </section>

      <section className="nmad-panel nmad-create-panel" aria-labelledby="create-stock-heading">
        <div className="nmad-panel-header"><div><h2 id="create-stock-heading">Stock</h2><p>Set the starting quantity. The product is not available to shoppers while it is a draft.</p></div></div>
        <div className="nmad-create-row">
          <Field name="stock" label="Quantity in stock" required errors={errors}>
            <input {...field("stock")} type="number" inputMode="numeric" min={0} max={2147483647} step={1} required/>
          </Field>
          <Field name="lowStockThreshold" label="Low-stock alert at" required errors={errors} hint="Show a low-stock alert when stock reaches this number of units.">
            <input {...field("lowStockThreshold",true)} type="number" inputMode="numeric" min={0} max={2147483647} step={1} required/>
          </Field>
        </div>
      </section>
    </fieldset>
    <div className="nmad-panel nmad-create-save-bar">
      <div><strong>Save as a draft</strong><p>You can add photos and product options and publish it later.</p></div>
      <div className="nmad-create-actions">
        {pending ? <button type="button" disabled className="nmad-product-secondary">Cancel</button> :
          <Link href="/admin/products" prefetch={false} className="nmad-product-secondary">Cancel</Link>}
        <button type="submit" className="nmad-primary-btn" disabled={pending} aria-busy={pending}>
          <Save size={17} aria-hidden="true"/>{pending ? "Saving draft" : "Save draft"}
        </button>
      </div>
    </div>
  </form>;
}

export default function AdminProductCreateForm({options}: {options: ProductFormOptions}) {
  const [version, setVersion] = useState(0);
  return <>
    <div className="nmad-page-heading nmad-create-heading">
      <div><Link href="/admin/products" prefetch={false} className="nmad-create-back"><ArrowLeft size={16} aria-hidden="true"/> All products</Link>
        <h1>Add product</h1><p>Create a draft to prepare a new product for your store.</p></div>
    </div>
    <CreateDraftForm key={version} options={options} onAnother={() => setVersion(value => value + 1)}/>
  </>;
}
