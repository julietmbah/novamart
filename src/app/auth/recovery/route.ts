import { NextResponse, type NextRequest } from "next/server";
import { createRecoveryClient as createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token_hash");
  const destination = request.nextUrl.clone();
  destination.pathname = "/auth/recovery/failed";
  destination.search = "";
  if (token && request.nextUrl.searchParams.get("type") === "recovery") {
    try {
      const supabase = await createClient();
      const { error } = await supabase.auth.verifyOtp({ token_hash: token, type: "recovery" });
      if (!error) destination.pathname = "/reset-password";
    } catch { /* Do not expose authentication tokens or provider errors. */ }
  }
  const response = NextResponse.redirect(destination, 303);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
