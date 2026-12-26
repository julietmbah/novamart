import { z } from "zod";

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, "Please enter your full name.").max(120, "Please use no more than 120 characters."),
    email: z.string().trim().max(254, "Please enter a valid email address.").pipe(z.email("Please enter a valid email address.")).transform((value) => value.toLowerCase()),
    password: z.string().min(8, "Please use at least 8 characters.").refine((value) => new TextEncoder().encode(value).length <= 72, "Please use a shorter password (maximum 72 bytes)."),
    confirmPassword: z.string().min(1, "Please confirm your password.").refine((value) => new TextEncoder().encode(value).length <= 72, "Please use a shorter password."),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Your passwords do not match.",
  });

export type RegisterFields = z.input<typeof registerSchema>;
export type RegisterErrors = Partial<Record<keyof RegisterFields, string>>;

export function fieldErrors(error: z.ZodError): RegisterErrors {
  const result: RegisterErrors = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (field === "fullName" || field === "email" || field === "password" || field === "confirmPassword") {
      result[field] ??= issue.message;
    }
  }
  return result;
}

export type RegisterResult =
  | { status: "submitted" | "active"; message: string }
  | { status: "error"; message: string; errors?: RegisterErrors };
