import { z } from "zod";
import { cartItemSchema, cartSchema, MAX_CART_QUANTITY } from "@/lib/cart/types";
export const shoppingActionSchema = z.discriminatedUnion("kind", [
  z.object({kind:z.literal("add"),item:cartItemSchema}),
  z.object({kind:z.literal("quantity"),item:cartItemSchema,quantity:z.number().int().min(1).max(MAX_CART_QUANTITY)}),
  z.object({kind:z.literal("remove"),item:cartItemSchema}),
  z.object({kind:z.literal("merge"),mergeId:z.uuid(),items:cartSchema}),
  z.object({kind:z.literal("wishlist"),productId:z.uuid(),saved:z.boolean()}),
]);
export type ShoppingAction = z.infer<typeof shoppingActionSchema>;
export const shoppingStateSchema = z.object({items:cartSchema,wishlist:z.array(z.uuid()).max(100),revision:z.number().int().nonnegative(),adjusted:z.boolean().optional(),alreadyMerged:z.boolean().optional()});
export const shoppingResponseSchema = z.object({userId:z.uuid().nullable(),state:shoppingStateSchema});
export type ShoppingResponse = z.infer<typeof shoppingResponseSchema>;
