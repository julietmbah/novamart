import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import AuthLayout from "@/components/auth/auth-layout";
import ResetPasswordForm from "@/components/auth/reset-password-form";
import { createRecoveryClient as createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Reset password", robots: { index: false, follow: false } };
async function ResetContent() {
  await connection();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user?.email_confirmed_at) return <div className="flex flex-col gap-4"><p className="text-sm text-muted">Your session is unavailable. Please request a new password reset link.</p><Link href="/forgot-password" className="nm-button nm-primary w-full">Request reset link</Link></div>;
  return <ResetPasswordForm />;
}
export default function ResetPasswordPage() {
  return <AuthLayout variant="login" images={["workspace", "smartwatch", "interior"]} title="Create a new password" description="Choose a strong, unique password to secure your account."><Suspense fallback={<p role="status" className="text-sm text-muted">Checking your session…</p>}><ResetContent /></Suspense></AuthLayout>;
}
