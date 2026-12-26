import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { customerSessionAllowed } from "@/lib/auth/customer-identity";

export async function GET(request: NextRequest) {
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  const destination = request.nextUrl.clone();
  destination.search = "";
  destination.pathname = "/auth/verification-failed";

  if (tokenHash && type === "email") {
    try {
      const supabase = await createClient();
      const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "email" });
      if (!error) {
        try {
          if (await customerSessionAllowed(supabase)) destination.pathname = "/auth/verified";
          else { await supabase.auth.signOut({scope:"local"}); destination.pathname = "/admin/login"; }
        } catch { await supabase.auth.signOut({scope:"local"}); }
      }
    } catch {
      // Do not expose credentials, tokens or raw provider errors.
    }
  }

  const response = NextResponse.redirect(destination, 303);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
