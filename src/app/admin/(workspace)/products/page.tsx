import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { can, type AdminAccess } from "@/lib/admin/access";
import { getAdminAccess } from "@/lib/admin/server";
import { parseProductListQuery, type ProductListParams, type ProductListQuery } from "@/lib/admin/products";
import { loadAdminProducts } from "@/lib/admin/products-server";
import AdminProductList from "@/components/admin/admin-product-list";
import AdminProductsSkeleton from "@/components/admin/admin-products-skeleton";

async function ProductResults({access, query}: {access: AdminAccess; query: ProductListQuery}) {
  const data = await loadAdminProducts(access, query);
  return <AdminProductList data={data} query={query}/>;
}

export default async function Page({searchParams}: {searchParams: Promise<ProductListParams>}) {
  await connection();
  const result = await getAdminAccess();
  if (result.status === "anonymous") redirect("/admin/login");
  if (result.status === "denied") redirect("/admin/access-denied");
  if (!can(result.access, "products.manage")) redirect("/admin/access-denied");
  const query = parseProductListQuery(await searchParams);
  return <Suspense fallback={<AdminProductsSkeleton/>}>
    <ProductResults access={result.access} query={query}/>
  </Suspense>;
}
