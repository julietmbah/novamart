import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { sessionCookieOptions, type SessionContext } from "./session-context";

async function createContextClient(context: SessionContext) {
  const cookieStore = await cookies();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    throw new Error("Supabase configuration is missing.");
  }

  return createServerClient(url, key, {
    cookieOptions: sessionCookieOptions(context),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },

      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot always modify cookies.
          // Session refresh is handled by the request proxy.
        }
      },
    },
  });
}

export async function createClient() { return createContextClient("customer"); }
export async function createAdminClient() { return createContextClient("admin"); }
export async function createRecoveryClient() { return createContextClient("recovery"); }

/** Public media always uses the anon role, even if a staff token is present. */
export function createAnonymousClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase configuration is missing.");
  return createSupabaseClient(url, key, {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
}
