import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CircleAlert } from "lucide-react";
import { can, type AdminAccess } from "@/lib/admin/access";
import { getAdminAccess } from "@/lib/admin/server";
import { loadProductFormOptions } from "@/lib/admin/product-create-server";
import { loadEditableProduct } from "@/lib/admin/product-edit-server";
import { isProductId } from "@/lib/admin/product-edit";
import AdminProductEditForm from "@/components/admin/admin-product-edit-form";
import AdminProductEditSkeleton from "@/components/admin/admin-product-edit-skeleton";

async function ProductForm({access,id}: {access:AdminAccess; id:string}) {
  const [result,options] = await Promise.all([loadEditableProduct(access,id),loadProductFormOptions(access)]);
  if (result.status !== "ready" || !options) return <section className="nmad-panel nmad-product-error" role="alert">
    <CircleAlert size={28} aria-hidden="true"/>
    <h1>{result.status === "missing" ? "Product not found" : "Unable to load product details"}</h1>
    <p>{result.status === "missing" ? "The product is no longer available." : "Check your connection and try again."}</p>
    <Link href="/admin/products" prefetch={false} className="nmad-product-secondary">Back to products</Link>
  </section>;
  return <AdminProductEditForm product={result.product} options={options} key={result.product.id}/>;
}

export default async function Page({params}: {params:Promise<{productId:string}>}) {
  await connection();
  const result = await getAdminAccess();
  if (result.status === "anonymous") redirect("/admin/login");
  if (result.status === "denied") redirect("/admin/access-denied");
  if (!can(result.access, "products.manage")) redirect("/admin/access-denied");
  const {productId} = await params;
  if (!isProductId(productId)) return <section className="nmad-panel nmad-product-error" role="alert">
    <CircleAlert size={28} aria-hidden="true"/>
    <h1>Product not found</h1><p>Return to the product list and select a product to edit.</p>
    <Link href="/admin/products" prefetch={false} className="nmad-product-secondary">Back to products</Link>
  </section>;
  return <Suspense fallback={<AdminProductEditSkeleton/>}><ProductForm access={result.access} id={productId.toLowerCase()}/></Suspense>;
}
