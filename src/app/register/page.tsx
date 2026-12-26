import type { Metadata } from "next";
import AuthLayout from "@/components/auth/auth-layout";
import RegisterForm from "@/components/auth/register-form";

export const metadata: Metadata = {
  title: "Create an account",
  description: "Create your NovaMart account.",
};

export default function RegisterPage() {
  return (
    <AuthLayout variant="register" images={["shopping", "fashion", "skincare"]} title="Create an account" description="Join NovaMart and discover a better way to shop.">
      <RegisterForm />
    </AuthLayout>
  );
}
