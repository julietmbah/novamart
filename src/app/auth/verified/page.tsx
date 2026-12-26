import { getCustomerUser } from "@/lib/auth/customer-identity";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { CircleCheck, LoaderCircle } from "lucide-react";
import AuthLayout from "@/components/auth/auth-layout";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Email confirmation",
};

async function ConfirmationStatus() {
  // Wait for an incoming request before checking authentication.
  // Prevents Date.now() errors during static prerendering.
  await connection();

  const supabase = await createClient();

  const { data, error } = await getCustomerUser(supabase);

  if (error || !data.user?.email_confirmed_at) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm leading-relaxed text-muted">
          We could not verify an active confirmed session.
          Please use your confirmation link or sign in once
          sign-in is available.
        </p>

        <Link
          className="nm-button nm-primary w-full"
          href="/login"
        >
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div
        role="status"
        className="rounded-xl border border-border bg-seafoam p-5 text-foreground"
      >
        <CircleCheck
          size={32}
          className="mb-3 text-primary"
          aria-hidden="true"
        />

        <h2 className="font-heading text-xl font-bold">
          Your email is verified
        </h2>

        <p className="mt-2 text-sm leading-relaxed">
          Your NovaMart account has been verified.
          You can return to the storefront.
          The dedicated sign-in and account features
          are being connected next.
        </p>
      </div>

      <Link
        href="/"
        className="nm-button nm-primary w-full"
      >
        Return to home
      </Link>
    </div>
  );
}

export default function VerifiedPage() {
  return (
    <AuthLayout
      variant="register"
      images={["shopping", "fashion", "skincare"]}
      title="Email confirmation"
      description="Let's make sure your NovaMart account is ready."
    >
      <Suspense
        fallback={
          <p
            role="status"
            className="flex items-center gap-2 text-sm text-muted"
          >
            <LoaderCircle
              className="animate-spin text-primary"
              size={18}
              aria-hidden="true"
            />

            Checking confirmation
          </p>
        }
      >
        <ConfirmationStatus />
      </Suspense>
    </AuthLayout>
  );
}