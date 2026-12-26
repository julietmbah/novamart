import { createAdminClient as createClient } from "@/lib/supabase/server";
import { can, type AdminAccess } from "../auth/access";
import { parseAdminAnalytics, type AdminAnalytics, type AnalyticsPeriod } from "./analytics";

// Uses the signed-in user's Supabase session, never a service-role client.
export async function loadAdminAnalytics(access: AdminAccess, days: AnalyticsPeriod): Promise<AdminAnalytics | null> {
  if (!can(access,"dashboard.read")) return null;
  try {
    const db = await createClient();
    const result = await db.rpc("admin_dashboard_analytics", {p_days: days});
    if (result.error) return null;
    return parseAdminAnalytics(result.data, days, access);
  } catch {
    return null;
  }
}
