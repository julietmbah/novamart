import type { Metadata } from "next";
import AuthLayout from "@/components/auth/auth-layout";
import LoginForm from "@/components/auth/login-form";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your NovaMart account.",
};

export default function LoginPage() {
  return (
    <AuthLayout
      variant="login"
      images={["workspace", "smartwatch", "interior"]}
      title="Welcome back"
      description="Sign in to continue your shopping journey."
    >
      <LoginForm />
    </AuthLayout>
  );
}