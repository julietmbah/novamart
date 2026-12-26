import type { Metadata } from "next";
import AuthLayout from "@/components/auth/auth-layout";
import ResendConfirmationForm from "@/components/auth/resend-confirmation-form";
export const metadata: Metadata = { title: "Resend verification email" };
export default function ResendVerificationPage() {
  return <AuthLayout variant="register" images={["shopping", "fashion", "skincare"]} title="Resend verification email" description="Enter your registered email address to request a new confirmation link."><ResendConfirmationForm /></AuthLayout>;
}
