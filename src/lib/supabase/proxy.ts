import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { routeSessionContext, sessionCookieOptions } from "./session-context";

export async function updateSession(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    throw new Error("Supabase configuration is missing.");
  }

  let response = NextResponse.next({
    request,
  });

  const supabase = createServerClient(url, key, {
    cookieOptions: sessionCookieOptions(routeSessionContext(request.nextUrl.pathname)),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },

      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }

        response = NextResponse.next({
          request,
        });

        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }

        for (const [name, value] of Object.entries(headers ?? {})) {
          response.headers.set(name, value);
        }

        response.headers.set(
          "Cache-Control",
          "private, no-store"
        );
      },
    },
  });

  // Verify authentication claims and refresh expired sessions.
  await supabase.auth.getClaims();

  return response;
}