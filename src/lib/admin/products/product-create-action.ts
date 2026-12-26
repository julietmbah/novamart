"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient as createClient } from "@/lib/supabase/server";
import { can } from "../auth/access";
import { getAdminAccess } from "../auth/server";
import { parseCreatedProduct, productDraftFailure, readProductDraft, validateProductDraft, type ProductDraftState } from "./product-create";

export async function createProductDraft(_previous: ProductDraftState, form: FormData): Promise<ProductDraftState> {
  void _previous;
  // This action is directly callable; never rely on the route or hidden button.
  try {
    const access = await getAdminAccess();
    if (access.status === "anonymous") return {status: "error", message: "Your session has expired. Sign in again to add products.", errors: {}};
    if (access.status !== "allowed" || !can(access.access, "products.manage")) {
      return {status: "error", message: "You do not have permission to add products.", errors: {}};
    }
    const validation = validateProductDraft(readProductDraft(form));
    if (!validation.ok) return {status: "error", message: "Check the highlighted fields and try again.", errors: validation.errors};
    const db = await createClient();
    const result = await db.rpc("admin_create_product_draft", validation.args);
    if (result.error) return productDraftFailure(result.error);
    // If a connection or response error occurs after commit, the unique SKU/slug
    // protection prevents a retry from silently creating another draft.
    const product = parseCreatedProduct(result.data, validation.args);
    revalidatePath("/admin/products");
    return {status: "success", product};
  } catch {
    return {status: "error", message: "We could not confirm the save. Check the product list before trying again.", errors: {}};
  }
}
