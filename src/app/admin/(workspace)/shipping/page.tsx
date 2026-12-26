import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getAdminAccess } from "@/lib/admin/auth/server";
import type { AdminAccess } from "@/lib/admin/auth/access";
import { canReadOrders } from "@/lib/admin/orders/orders";
import { defaultFulfilmentQuery } from "@/lib/admin/fulfilment/fulfilment";
import { loadFulfilmentList } from "@/lib/admin/fulfilment/fulfilment-server";
import AdminFulfilmentList from "@/components/admin/fulfilment/admin-fulfilment-list";
import AdminOrdersSkeleton from "@/components/admin/orders/admin-orders-skeleton";

async function Results({access}:{access:AdminAccess}){
  const result=await loadFulfilmentList(access,defaultFulfilmentQuery);
  if(result.status==="denied")redirect("/admin/access-denied");
  return <AdminFulfilmentList initialData={result.status==="ready"?result.data:null}/>;
}
export default async function Page(){
  await connection();
  const result=await getAdminAccess();
  if(result.status==="anonymous")redirect("/admin/login");
  if (result.status === "mfa_required") redirect("/admin/mfa");
  if(result.status==="denied"||!canReadOrders(result.access))redirect("/admin/access-denied");
  return <Suspense fallback={<AdminOrdersSkeleton/>}><Results access={result.access}/></Suspense>;
}
