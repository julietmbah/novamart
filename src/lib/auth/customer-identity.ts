import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

/** Do not infer staff membership from a profile or user-editable metadata. */
export async function customerSessionAllowed(db: Client): Promise<boolean> {
  const { data, error } = await db.rpc("customer_session_allowed");
  if (error || typeof data !== "boolean") throw new Error("Account classification unavailable");
  return data;
}

/** A legacy or manually supplied staff token in the customer cookie is not a
 * customer. Public browsing can continue as a guest. Classification failures
 * throw rather than enabling a protected action or silently preparing an order. */
export async function getCustomerUser(db: Client) {
  const result = await db.auth.getUser();
  if (result.error || !result.data.user?.email_confirmed_at) return result;
  if (!await customerSessionAllowed(db)) return { data: { user: null }, error: null };
  return result;
}
