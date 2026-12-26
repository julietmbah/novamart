import { getCustomerUser } from "@/lib/auth/customer-identity";
import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Navbar from "@/components/shared/navbar";
import CustomerOrders, { CustomerOrdersLoading } from "@/components/account/orders/customer-orders";
import { createClient } from "@/lib/supabase/server";


export const metadata:Metadata={title:"My orders",robots:{index:false,follow:false}};
async function OrderContent(){
  await connection();
  const db=await createClient();
  const {data,error}=await getCustomerUser(db);
  if(error||!data.user?.email_confirmed_at)redirect("/login");
  return <CustomerOrders />;
}
export default function OrdersPage(){
  return <div id="top" className="nm-store nma-page"><Navbar/><main id="main-content" tabIndex={-1} className="nma-main"><Suspense fallback={<div className="nma-shell nmo-shell"><CustomerOrdersLoading/></div>}><OrderContent/></Suspense></main></div>;
}
