import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getAdminAccess } from "@/lib/admin/auth/server";
import type { AdminAccess } from "@/lib/admin/auth/access";
import { canReadOrders,defaultOrderQuery } from "@/lib/admin/orders/orders";
import { loadAdminOrders } from "@/lib/admin/orders/orders-server";
import AdminOrderList from "@/components/admin/orders/admin-order-list";
import AdminOrdersSkeleton from "@/components/admin/orders/admin-orders-skeleton";

async function OrderResults({access}:{access:AdminAccess}){
  const result=await loadAdminOrders(access,defaultOrderQuery);
  if(result.status==="denied")redirect("/admin/access-denied");
  return <AdminOrderList initialData={result.status==="ready"?result.data:null}/>;
}

export default async function Page(){
  await connection();
  const result=await getAdminAccess();
  if(result.status==="anonymous")redirect("/admin/login");
  if (result.status === "mfa_required") redirect("/admin/mfa");
  if(result.status==="denied"||!canReadOrders(result.access))redirect("/admin/access-denied");
  return <Suspense fallback={<AdminOrdersSkeleton/>}><OrderResults access={result.access}/></Suspense>;
}
