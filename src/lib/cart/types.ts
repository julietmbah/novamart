import { z } from "zod";

export const MAX_CART_LINES = 50;
export const MAX_CART_QUANTITY = 99;
export const cartItemSchema = z.object({
  productId: z.uuid(),
  variantId: z.uuid().nullable(),
  quantity: z.number().int().min(1).max(MAX_CART_QUANTITY),
});
export type CartItem = z.infer<typeof cartItemSchema>;
export const cartSchema = z.array(cartItemSchema).max(MAX_CART_LINES).refine(
  items => new Set(items.map(item => `${item.productId}:${item.variantId ?? "base"}`)).size === items.length,
  "Duplicate cart items",
);
export const cartKey = (item: Pick<CartItem, "productId" | "variantId">) => `${item.productId}:${item.variantId ?? "base"}`;
export type CartQuote = CartItem & {
  name: string | null;
  slug: string | null;
  image: string | null;
  options: Record<string, string>;
  price: number | null;
  compareAtPrice: number | null;
  stock: number;
  available: boolean;
  message: string | null;
};
