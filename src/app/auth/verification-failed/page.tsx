import type { Metadata } from "next";
import Link from "next/link";
import { CircleAlert } from "lucide-react";
import AuthLayout from "@/components/auth/auth-layout";

export const metadata: Metadata = { title: "Email confirmation unsuccessful" };

export default function VerificationFailedPage() {
  return (
    <AuthLayout variant="register" images={["shopping", "fashion", "skincare"]} title="Unable to confirm email" description="We could not verify this confirmation link.">
      <div className="flex flex-col gap-5">
        <div role="alert" className="rounded-xl border border-border bg-background p-5 text-sm leading-relaxed text-muted">
          <CircleAlert size={26} className="mb-3 text-primary" aria-hidden="true" />
          Your link may have expired or already been used. If you previously confirmed your email, your account may already be verified. You can request a new verification email below.
        </div>
        <Link href="/resend-verification" className="nm-button nm-primary w-full">Resend verification email</Link>
        <Link href="/login" className="text-center text-sm font-semibold text-primary hover:underline">Back to sign in</Link>
        <Link href="/" className="text-center text-sm font-semibold text-primary hover:underline">Return to home</Link>
      </div>
    </AuthLayout>
  );
}
