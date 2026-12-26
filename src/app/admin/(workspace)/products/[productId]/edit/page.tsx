import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CircleAlert } from "lucide-react";
import { can, type AdminAccess } from "@/lib/admin/auth/access";
import { getAdminAccess } from "@/lib/admin/auth/server";
import { isProductId } from "@/lib/admin/products/product-edit";
import { loadEditableProduct } from "@/lib/admin/products/product-edit-server";
import { loadProductFormOptions } from "@/lib/admin/products/product-create-server";
import AdminProductEditForm from "@/components/admin/products/admin-product-edit-form";
import AdminProductEditSkeleton from "@/components/admin/products/admin-product-edit-skeleton";

function EditError({missing}: {missing:boolean}) {
  return <section className="nmad-panel nmad-product-error" role="alert">
    <CircleAlert size={28} aria-hidden="true"/>
    <h1>{missing ? "Product not found" : "Unable to load product details"}</h1>
    <p>{missing ? "Return to Products and choose an existing product." : "Check your connection and try again."}</p>
    <Link href="/admin/products" prefetch={false} className="nmad-product-secondary">Back to products</Link>
  </section>;
}

async function ProductForm({access,id}: {access:AdminAccess;id:string}) {
  const [result, options] = await Promise.all([
    loadEditableProduct(access,id),
    loadProductFormOptions(access),
  ]);
  if (result.status !== "ready") return <EditError missing={result.status==="missing"}/>;
  if (!options) return <EditError missing={false}/>;
  return <AdminProductEditForm product={result.product} options={options} key={id}/>;
}

export default async function Page({params}: {params:Promise<{productId:string}>}) {
  await connection();
  const result = await getAdminAccess();
  if (result.status === "anonymous") redirect("/admin/login");
  if (result.status === "mfa_required") redirect("/admin/mfa");
  if (result.status === "denied") redirect("/admin/access-denied");
  if (!can(result.access, "products.manage")) redirect("/admin/access-denied");
  const {productId} = await params;
  const id = productId.toLowerCase();
  if (!isProductId(id)) return <EditError missing/>;
  return <Suspense fallback={<AdminProductEditSkeleton/>}><ProductForm access={result.access} id={id}/></Suspense>;
}
