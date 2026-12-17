import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Navbar from "@/components/navbar";
import CustomerOrders from "@/components/account/customer-orders";
import { createClient } from "@/lib/supabase/server";


export const metadata:Metadata={title:"My orders",robots:{index:false,follow:false}};
async function OrderContent(){
  await connection();
  const db=await createClient();
  const {data,error}=await db.auth.getUser();
  if(error||!data.user?.email_confirmed_at)redirect("/login");
  return <CustomerOrders />;
}
export default function OrdersPage(){
  return <div id="top" className="nm-store nma-page"><Navbar/><main id="main-content" className="nma-main"><Suspense fallback={<div className="nma-shell" role="status">Loading your orders…</div>}><OrderContent/></Suspense></main></div>;
}
