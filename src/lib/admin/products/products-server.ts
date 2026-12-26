import "server-only";
import { createAdminClient as createClient } from "@/lib/supabase/server";
import { can, type AdminAccess } from "../auth/access";
import { parseProductList, productListRpcArgs, type ProductList, type ProductListQuery } from "./products";

// Use the signed-in user's session. The RPC checks both permissions independently.
export async function loadAdminProducts(access: AdminAccess, query: ProductListQuery): Promise<ProductList | null> {
  if (!can(access, "dashboard.read") || !can(access, "products.manage")) return null;
  try {
    const db = await createClient();
    const result = await db.rpc("admin_list_products", productListRpcArgs(query));
    if (result.error) return null;
    return parseProductList(result.data, query);
  } catch {
    return null;
  }
}
