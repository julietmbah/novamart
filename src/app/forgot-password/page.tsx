import type { Metadata } from "next";
import AuthLayout from "@/components/auth/auth-layout";
import ForgotPasswordForm from "@/components/auth/forgot-password-form";

export const metadata: Metadata = {
  title: "Forgot password",
  description: "Get help recovering access to your NovaMart account.",
};

export default function ForgotPasswordPage() {
  return (
    <AuthLayout
      variant="login"
      images={["workspace", "smartwatch", "interior"]}
      title="Forgot your password?"
      description="Enter the email address linked to your account to get started."
    >
      <ForgotPasswordForm />
    </AuthLayout>
  );
}
