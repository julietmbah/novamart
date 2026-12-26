import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CircleAlert } from "lucide-react";
import { can, type AdminAccess } from "@/lib/admin/auth/access";
import { getAdminAccess } from "@/lib/admin/auth/server";
import { loadProductFormOptions } from "@/lib/admin/products/product-create-server";
import AdminProductCreateForm from "@/components/admin/products/admin-product-create-form";
import AdminProductCreateSkeleton from "@/components/admin/products/admin-product-create-skeleton";

async function ProductForm({access}: {access: AdminAccess}) {
  const options = await loadProductFormOptions(access);
  if (!options || !options.categories.length) return <section className="nmad-panel nmad-product-error" role="alert">
    <CircleAlert size={28} aria-hidden="true"/>
    <h1>{options ? "A category is needed" : "Unable to load the product form"}</h1>
    <p>{options ? "At least one active category is needed before you can add a product." : "Check your connection, then return to Products and try again."}</p>
    <Link href="/admin/products" prefetch={false} className="nmad-product-secondary">Back to products</Link>
  </section>;
  return <AdminProductCreateForm options={options}/>;
}

export default async function Page() {
  await connection();
  const result = await getAdminAccess();
  if (result.status === "anonymous") redirect("/admin/login");
  if (result.status === "mfa_required") redirect("/admin/mfa");
  if (result.status === "denied") redirect("/admin/access-denied");
  if (!can(result.access, "products.manage")) redirect("/admin/access-denied");
  return <Suspense fallback={<AdminProductCreateSkeleton/>}><ProductForm access={result.access}/></Suspense>;
}
