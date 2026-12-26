import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { CircleAlert } from "lucide-react";
import { getAdminAccess } from "@/lib/admin/auth/server";
import type { AdminAccess } from "@/lib/admin/auth/access";
import { canReadOrders,isAdminOrderId } from "@/lib/admin/orders/orders";
import { loadOrderFulfilment } from "@/lib/admin/fulfilment/fulfilment-server";
import AdminOrderDetail from "@/components/admin/orders/admin-order-detail";
import AdminOrdersSkeleton from "@/components/admin/orders/admin-orders-skeleton";

function OrderError({missing}:{missing:boolean}){
  return <section className="nmad-panel nmad-product-error" role="alert">
    <CircleAlert size={28} aria-hidden="true"/>
    <h1>{missing?"Order not found":"Unable to load order details"}</h1>
    <p>{missing?"Return to Orders and select an existing order.":"Check your connection and refresh the page to try again."}</p>
    <Link href="/admin/orders" prefetch={false} className="nmad-product-secondary">Back to orders</Link>
  </section>;
}
async function OrderResults({access,id}:{access:AdminAccess;id:string}){
  const result=await loadOrderFulfilment(access,id);
  if(result.status==="denied")redirect("/admin/access-denied");
  return result.status==="ready"?<AdminOrderDetail data={result.data}/>:<OrderError missing={result.status==="missing"}/>;
}
export default async function Page({params}:{params:Promise<{orderId:string}>}){
  await connection();
  const result=await getAdminAccess();
  if(result.status==="anonymous")redirect("/admin/login");
  if (result.status === "mfa_required") redirect("/admin/mfa");
  if(result.status==="denied"||!canReadOrders(result.access))redirect("/admin/access-denied");
  const {orderId}=await params;
  if(!isAdminOrderId(orderId))return <OrderError missing/>;
  return <Suspense fallback={<AdminOrdersSkeleton detail/>}><OrderResults access={result.access} id={orderId}/></Suspense>;
}
