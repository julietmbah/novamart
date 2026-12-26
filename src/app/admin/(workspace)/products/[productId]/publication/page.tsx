import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CircleAlert } from "lucide-react";
import { can,type AdminAccess } from "@/lib/admin/auth/access";
import { getAdminAccess } from "@/lib/admin/auth/server";
import { isPublicationId } from "@/lib/admin/products/product-publication";
import { loadPublication } from "@/lib/admin/products/product-publication-server";
import AdminProductPublication from "@/components/admin/products/admin-product-publication";
import AdminProductPublicationSkeleton from "@/components/admin/products/admin-product-publication-skeleton";

function PublicationError({missing=false}:{missing?:boolean}){
  return <section className="nmad-panel nmad-product-error" role="alert">
    <CircleAlert size={28} aria-hidden="true"/><h1>{missing?"Product not found":"Unable to load product visibility"}</h1>
    <p>{missing?"Choose another product from your list.":"Check the database migration and your connection, then reload."}</p>
    <Link href="/admin/products" prefetch={false} className="nmad-product-secondary">Back to products</Link>
  </section>;
}
async function PublicationContent({access,id}:{access:AdminAccess;id:string}){
  const result=await loadPublication(access,id);
  if(result.status!=="ready")return <PublicationError missing={result.status==="missing"}/>;
  return <AdminProductPublication initial={result.product} key={id}/>;
}
export default async function Page({params}:{params:Promise<{productId:string}>}){
  await connection();
  const result=await getAdminAccess();
  if(result.status==="anonymous")redirect("/admin/login");
  if (result.status === "mfa_required") redirect("/admin/mfa");
  if(result.status==="denied")redirect("/admin/access-denied");
  if(!can(result.access,"dashboard.read")||!can(result.access,"products.manage"))redirect("/admin/access-denied");
  const {productId}=await params;
  if(!isPublicationId(productId))return <PublicationError missing/>;
  return <Suspense fallback={<AdminProductPublicationSkeleton/>}><PublicationContent access={result.access} id={productId.toLowerCase()}/></Suspense>;
}
