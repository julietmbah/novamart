import { z } from "zod";
export const profileSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name.").max(120, "Use at most 120 characters."),
  phone: z.string().trim().max(32, "Use at most 32 characters.").refine(v => !v || (/^[+0-9().\s-]+$/.test(v) && v.replace(/\D/g, "").length >= 7 && v.replace(/\D/g, "").length <= 15), "Enter a valid phone number or leave it blank."),
});
