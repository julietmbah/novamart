import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CircleAlert } from "lucide-react";
import { can,type AdminAccess } from "@/lib/admin/auth/access";
import { getAdminAccess } from "@/lib/admin/auth/server";
import { isInventoryId } from "@/lib/admin/products/product-variants";
import { loadInventory } from "@/lib/admin/products/product-variants-server";
import AdminProductVariants from "@/components/admin/products/admin-product-variants";
import AdminProductVariantsSkeleton from "@/components/admin/products/admin-product-variants-skeleton";

function InventoryError({missing}: {missing:boolean}) {
  return <section className="nmad-panel nmad-product-error" role="alert">
    <CircleAlert size={28} aria-hidden="true"/>
    <h1>{missing?"Product not found":"Unable to load pricing and product options"}</h1>
    <p>{missing?"Return to Products and choose an existing product.":"Check your connection and try again."}</p>
    <Link href="/admin/products" prefetch={false} className="nmad-product-secondary">Back to products</Link>
  </section>;
}
async function InventoryContent({access,id}:{access:AdminAccess;id:string}) {
  const result=await loadInventory(access,id);
  if(result.status!=="ready") return <InventoryError missing={result.status==="missing"}/>;
  return <AdminProductVariants initial={result.inventory} key={id}/>;
}
export default async function Page({params}:{params:Promise<{productId:string}>}) {
  await connection();
  const result=await getAdminAccess();
  if(result.status==="anonymous") redirect("/admin/login");
  if (result.status === "mfa_required") redirect("/admin/mfa");
  if(result.status==="denied") redirect("/admin/access-denied");
  if(!can(result.access,"products.manage")) redirect("/admin/access-denied");
  const {productId}=await params;
  if(!isInventoryId(productId.toLowerCase())) return <InventoryError missing/>;
  return <Suspense fallback={<AdminProductVariantsSkeleton/>}><InventoryContent access={result.access} id={productId.toLowerCase()}/></Suspense>;
}
