import { z } from "zod";

export const emailSchema = z.string().trim().max(254, "Enter a valid email address.").pipe(z.email("Enter a valid email address.")).transform(v => v.toLowerCase());
export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1, "Enter your password.").max(1024, "Password is too long.") });
export const resetSchema = z.object({
  password: z.string().min(8, "Use at least 8 characters.").refine(v => new TextEncoder().encode(v).length <= 72, "Use a password of at most 72 bytes."),
  confirmPassword: z.string().min(1, "Confirm your password.").max(1024, "Password is too long."),
}).refine(v => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Your passwords do not match." });
export type AuthResult = { ok: boolean; message: string };
