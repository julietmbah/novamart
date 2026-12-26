import { connection, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { canonicalDeliveryState, eligibleShipping, validShippingMethod } from "@/lib/checkout/shipping/delivery";
const headers={"Cache-Control":"private, no-store, max-age=0"};
export async function GET(request:Request) {
  await connection();
  const state=canonicalDeliveryState(new URL(request.url).searchParams.get("state")??"");
  if(!state)return NextResponse.json({message:"Choose the state where your order should be delivered."},{status:400,headers});
  try {
    const db=await createClient();
    const {data,error}=await db.from("shipping_methods").select("id,code,name,description,fee_kobo,currency,destination_state,min_delivery_days,max_delivery_days").eq("is_active",true).eq("currency","NGN").order("fee_kobo").order("name");
    if(error)throw error;
    const methods=eligibleShipping((data??[]).filter(validShippingMethod),state);
    return NextResponse.json({methods},{headers});
  } catch { return NextResponse.json({message:"We couldn’t load delivery options. Please try again."},{status:503,headers}); }
}
