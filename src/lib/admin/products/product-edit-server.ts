import "server-only";
import { createAdminClient as createClient } from "@/lib/supabase/server";
import { can, type AdminAccess } from "../auth/access";
import { parseEditableProduct, type EditableProduct } from "./product-edit";

export async function loadEditableProduct(access: AdminAccess, id: string):
  Promise<{status:"ready"; product:EditableProduct} | {status:"missing" | "error"}> {
  if (!can(access, "dashboard.read") || !can(access, "products.manage")) return {status:"error"};
  try {
    const db = await createClient();
    const result = await db.rpc("admin_get_product_for_edit", {p_product_id:id});
    if (result.error) return {status:"error"};
    if (result.data === null) return {status:"missing"};
    return {status:"ready",product:parseEditableProduct(result.data,id)};
  } catch {
    return {status:"error"};
  }
}
