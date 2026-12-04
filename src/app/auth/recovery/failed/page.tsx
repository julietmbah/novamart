import type { Metadata } from "next";
import Link from "next/link";
import AuthLayout from "@/components/auth/auth-layout";

export const metadata: Metadata = { title: "Password reset link unavailable" };
export default function RecoveryFailedPage() {
  return <AuthLayout variant="login" images={["workspace", "smartwatch", "interior"]} title="Unable to reset password" description="This reset link may have expired or already been used.">
    <div className="flex flex-col gap-4"><p className="text-sm text-muted">Request a fresh reset link and open the newest email on the computer running NovaMart.</p><Link href="/forgot-password" className="nm-button nm-primary w-full">Request new link</Link><Link href="/login" className="text-center text-sm font-semibold text-primary">Back to sign in</Link></div>
  </AuthLayout>;
}
