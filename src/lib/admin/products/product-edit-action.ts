"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient as createClient } from "@/lib/supabase/server";
import { can } from "../auth/access";
import { getAdminAccess } from "../auth/server";
import { parseEditedProduct, productEditFailure, validateProductEdit, type ProductEditState } from "./product-edit";

export async function editProduct(_previous: ProductEditState, form: FormData): Promise<ProductEditState> {
  void _previous;
  try {
    const access = await getAdminAccess();
    if (access.status === "anonymous") return {status:"error",errors:{},message:"Your session has expired. Sign in again to edit products."};
    if (access.status !== "allowed" || !can(access.access, "products.manage")) {
      return {status:"error",errors:{},message:"You do not have permission to edit products."};
    }
    const validation = validateProductEdit(form);
    if (!validation.ok) return {status:"error",message:validation.message,errors:validation.errors};
    const db = await createClient();
    const result = await db.rpc("admin_update_product_info", validation.args);
    if (result.error) return productEditFailure(result.error);
    const product = parseEditedProduct(result.data,validation.args);
    revalidatePath("/admin/products");
    revalidatePath("/admin");
    // Invalidate both old and new public product URLs, including changed slugs.
    revalidatePath("/products/[slug]", "page");
    revalidatePath("/products");
    revalidatePath("/");
    return {status:"success",product};
  } catch {
    return {status:"error",errors:{},message:"We could not confirm the save. Return to the product list and check the latest details before trying again."};
  }
}
