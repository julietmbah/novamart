import "server-only";
import { createAdminClient as createClient } from "@/lib/supabase/server";
import { can, type AdminAccess } from "../auth/access";
import { parseProductFormOptions, type ProductFormOptions } from "./product-create";

export async function loadProductFormOptions(access: AdminAccess): Promise<ProductFormOptions | null> {
  if (!can(access, "dashboard.read") || !can(access, "products.manage")) return null;
  try {
    const db = await createClient();
    const result = await db.rpc("admin_product_form_options");
    if (result.error) return null;
    return parseProductFormOptions(result.data);
  } catch {
    return null;
  }
}
