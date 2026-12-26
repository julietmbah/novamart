import { getCustomerUser } from "@/lib/auth/customer-identity";
import { connection, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  await connection();
  const headers = { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie" };
  try {
    const supabase = await createClient();
    const { data, error } = await getCustomerUser(supabase);
    if (error && error.name !== "AuthSessionMissingError" && error.status !== 401 && error.status !== 403) {
      return NextResponse.json({ authenticated: false }, { status: 503, headers });
    }
    return NextResponse.json({ authenticated: Boolean(!error && data.user?.email_confirmed_at) }, { headers });
  } catch {
    return NextResponse.json({ authenticated: false }, { status: 503, headers });
  }
}
