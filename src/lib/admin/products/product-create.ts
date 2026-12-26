export const productInfoFields = ["name", "sku", "slug", "category", "subcategory", "brand", "shortDescription", "description"] as const;
export type ProductInfoField = typeof productInfoFields[number];
export type ProductInfoFields = Record<ProductInfoField, string>;
export const productDraftFields = [...productInfoFields, "price", "compareAtPrice", "stock", "lowStockThreshold"] as const;
export type ProductDraftField = typeof productDraftFields[number];
export type ProductDraftFields = Record<ProductDraftField, string>;
export type ProductDraftErrors = Partial<Record<ProductDraftField, string>>;
export type ProductFormOptions = {
  categories: {id: string; name: string}[];
  subcategories: {id: string; categoryId: string; name: string}[];
  brands: string[];
};
export type CreatedProduct = {id: string; name: string; sku: string; slug: string; status: "draft"};
export type ProductDraftState =
  | {status: "idle"}
  | {status: "error"; message: string; errors: ProductDraftErrors}
  | {status: "success"; product: CreatedProduct};

export const initialProductDraft: ProductDraftFields = {
  name: "", sku: "", slug: "", category: "", subcategory: "", brand: "",
  shortDescription: "", description: "", price: "", compareAtPrice: "", stock: "0", lowStockThreshold: "5",
};
export const initialProductDraftState: ProductDraftState = {status: "idle"};
const intMax = 2147483647;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const generatedSkuPattern = /^NM-[0-9]{6,19}$/;
const slugPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const length = (value: string) => Array.from(value).length;

export function makeProductSlug(name: string): string {
  return name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 180).replace(/-+$/g, "");
}

/** Exact integer kobo conversion without floating-point monetary multiplication. */
export function parseNairaToKobo(value: string): number | null {
  const raw = value.trim();
  if (!/^[0-9]{1,8}(\.[0-9]{1,2})?$/.test(raw)) return null;
  const [whole, fraction = ""] = raw.split(".");
  const kobo = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return kobo > 0 && kobo <= intMax ? kobo : null;
}

function parseQuantity(value: string): number | null {
  const raw = value.trim();
  if (!/^[0-9]{1,10}$/.test(raw)) return null;
  const units = Number(raw);
  return units <= intMax ? units : null;
}

export function readProductDraft(form: Pick<FormData, "get">): ProductDraftFields {
  const result = {...initialProductDraft};
  for (const field of productDraftFields) {
    const value = field === "sku" ? null : form.get(field);
    result[field] = typeof value === "string" ? value : "";
  }
  return result;
}

export type ProductDraftRpcArgs = {
  p_name: string; p_sku: null; p_slug: string; p_category: string; p_subcategory: string | null;
  p_brand: string | null; p_short_description: string | null; p_description: string;
  p_price: number; p_compare_at_price: number | null; p_stock: number; p_low_stock_threshold: number;
};

export type ProductInfoRpcArgs = Pick<ProductDraftRpcArgs, "p_name" | "p_sku" | "p_slug" | "p_category" |
  "p_subcategory" | "p_brand" | "p_short_description" | "p_description">;

export function validateProductInfo(fields: ProductInfoFields):
  {ok: true; args: ProductInfoRpcArgs} | {ok: false; errors: ProductDraftErrors} {
  const name = fields.name.trim(), slug = fields.slug.trim().toLowerCase();
  const category = fields.category.trim().toLowerCase(), subcategory = fields.subcategory.trim().toLowerCase();
  const brand = fields.brand.trim(), shortDescription = fields.shortDescription.trim(), description = fields.description.trim();
  const errors: ProductDraftErrors = {};
  const hasNull = (value: string) => value.includes("\u0000");
  if (length(name) < 2 || length(name) > 200 || hasNull(name)) errors.name = "Enter a product name between 2 and 200 characters.";
  if (!slugPattern.test(slug) || length(slug) > 180) errors.slug = "Use lowercase letters, numbers and single hyphens for the product web address.";
  if (!uuidPattern.test(category)) errors.category = "Choose a category.";
  if (subcategory && !uuidPattern.test(subcategory)) errors.subcategory = "Choose a valid subcategory.";
  if (length(brand) > 100 || hasNull(brand)) errors.brand = "Enter up to 100 characters for the brand.";
  if (length(shortDescription) > 300 || hasNull(shortDescription)) errors.shortDescription = "Keep the short description within 300 characters.";
  if (!description || length(description) > 5000 || hasNull(description)) errors.description = "Enter a description of up to 5,000 characters.";
  if (Object.keys(errors).length) return {ok: false, errors};
  return {ok: true, args: {p_name: name, p_sku: null, p_slug: slug, p_category: category,
    p_subcategory: subcategory || null, p_brand: brand || null, p_short_description: shortDescription || null,
    p_description: description}};
}

export function validateProductDraft(fields: ProductDraftFields):
  {ok: true; args: ProductDraftRpcArgs} | {ok: false; errors: ProductDraftErrors} {
  const info = validateProductInfo(fields);
  const errors: ProductDraftErrors = info.ok ? {} : {...info.errors};
  const price = parseNairaToKobo(fields.price);
  const compareAt = fields.compareAtPrice.trim() ? parseNairaToKobo(fields.compareAtPrice) : null;
  const stock = parseQuantity(fields.stock), threshold = parseQuantity(fields.lowStockThreshold);
  if (price === null) errors.price = "Enter a price from ₦0.01 to ₦21,474,836.47, with up to two decimal places.";
  if (fields.compareAtPrice.trim() && (compareAt === null || (price !== null && compareAt <= price))) {
    errors.compareAtPrice = "Enter an original price greater than the selling price, or leave it empty.";
  }
  if (stock === null) errors.stock = "Enter a whole number from 0 to 2,147,483,647.";
  if (threshold === null) errors.lowStockThreshold = "Enter a whole number from 0 to 2,147,483,647.";
  if (!info.ok || Object.keys(errors).length || price === null || stock === null || threshold === null) return {ok: false, errors};
  return {ok: true, args: {...info.args, p_price: price, p_compare_at_price: compareAt, p_stock: stock,
    p_low_stock_threshold: threshold}};
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid product form response");
  return value as Record<string, unknown>;
}
function exact(row: Record<string, unknown>, keys: string[]) {
  if (Object.keys(row).length !== keys.length || !keys.every(key => Object.hasOwn(row, key))) throw new Error("Invalid product form response");
}
function id(value: unknown): string {
  if (typeof value !== "string" || !uuidPattern.test(value)) throw new Error("Invalid product form response");
  return value;
}
function label(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || length(value) > 100) throw new Error("Invalid product form response");
  return value;
}
export function parseProductFormOptions(value: unknown): ProductFormOptions {
  const row = object(value);
  exact(row, ["categories", "subcategories", "brands"]);
  if (!Array.isArray(row.categories) || !Array.isArray(row.subcategories) || !Array.isArray(row.brands) || row.brands.length > 200) {
    throw new Error("Invalid product form response");
  }
  const categories = row.categories.map((value: unknown) => {
    const entry = object(value); exact(entry, ["id", "name"]);
    return {id: id(entry.id), name: label(entry.name)};
  });
  const ids = new Set(categories.map(entry => entry.id));
  if (ids.size !== categories.length) throw new Error("Invalid product form response");
  const subcategories = row.subcategories.map((value: unknown) => {
    const entry = object(value); exact(entry, ["id", "categoryId", "name"]);
    const categoryId = id(entry.categoryId);
    if (!ids.has(categoryId)) throw new Error("Invalid product form response");
    return {id: id(entry.id), categoryId, name: label(entry.name)};
  });
  if (new Set(subcategories.map(entry => entry.id)).size !== subcategories.length) throw new Error("Invalid product form response");
  return {categories, subcategories, brands: row.brands.map(label)};
}

export function parseCreatedProduct(value: unknown, args: ProductDraftRpcArgs): CreatedProduct {
  const row = object(value);
  exact(row, ["id", "name", "sku", "slug", "status"]);
  if (row.status !== "draft" || row.name !== args.p_name || typeof row.sku !== "string" || !generatedSkuPattern.test(row.sku) || row.slug !== args.p_slug) {
    throw new Error("Invalid product creation response");
  }
  return {id: id(row.id), name: args.p_name, sku: row.sku, slug: args.p_slug, status: "draft"};
}

export function productDraftFailure(error: {code?: string; message?: string}): ProductDraftState {
  const field = error.code === "23505" && error.message === "ADMIN_PRODUCT_DUPLICATE_SKU" ? "sku" :
    error.code === "23505" && error.message === "ADMIN_PRODUCT_DUPLICATE_SLUG" ? "slug" :
    error.code === "22023" && error.message === "ADMIN_PRODUCT_INVALID_CATEGORY" ? "category" :
    error.code === "22023" && error.message === "ADMIN_PRODUCT_INVALID_SUBCATEGORY" ? "subcategory" : null;
  if (field === "sku") return {status:"error",message:"A product code conflict occurred. Try saving again.",errors:{sku:"A product code conflict occurred."}};
  if (error.message === "ADMIN_SKU_AUTOMATIC" || error.message === "ADMIN_SKU_IMMUTABLE") return {status:"error",message:"Product codes are assigned automatically and cannot be changed. Reload the page.",errors:{}};
  if (field) {
    const messages = {sku: "A product code conflict occurred. Try saving again.",
      slug: "This web address is already in use. Choose a different address.",
      category: "This category is no longer available. Choose another category.",
      subcategory: "Choose an available subcategory that belongs to the selected category."};
    return {status: "error", message: "Check the highlighted fields and try again.", errors: {[field]: messages[field]}};
  }
  return {status: "error", message: error.code === "42501" ? "You do not have permission to add products." :
    error.code === "22023" ? "Check your product details and try again." :
    "We could not save the product. Please check your connection and try again.", errors: {}};
}
