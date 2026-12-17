import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Navbar from "@/components/navbar";
import CustomerPayments from "@/components/account/customer-payments";
import { createClient } from "@/lib/supabase/server";

export const metadata:Metadata={title:"Payment history",robots:{index:false,follow:false}};
async function PaymentContent(){
  await connection();
  const db=await createClient();
  const {data,error}=await db.auth.getUser();
  if(error||!data.user?.email_confirmed_at)redirect("/login");
  return <CustomerPayments/>;
}
export default function PaymentsPage(){
  return <div id="top" className="nm-store nma-page"><Navbar/><main id="main-content" className="nma-main"><Suspense fallback={<div className="nma-shell" role="status">Loading your payments…</div>}><PaymentContent/></Suspense></main></div>;
}
