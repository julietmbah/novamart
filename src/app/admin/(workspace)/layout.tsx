import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import AdminShell from "@/components/admin/layout/admin-shell";
import { getAdminAccess } from "@/lib/admin/auth/server";
import { adminRoleLabels, visibleAdminSections } from "@/lib/admin/navigation";

export const metadata: Metadata = {
  title: "Administration",
  robots: { index: false, follow: false },
};

async function ProtectedWorkspace({ children }: { children: ReactNode }) {
  await connection();
  const result = await getAdminAccess();
  if (result.status === "anonymous") redirect("/admin/login");
  if (result.status === "mfa_required") redirect("/admin/mfa");
  if (result.status === "denied") redirect("/admin/access-denied");

  // The shared layout supplies the current authorized navigation. Each page
  // still checks the session/permission on the server before returning content.
  return (
    <AdminShell
      email={result.email}
      roleLabel={adminRoleLabels[result.access.role]}
      sections={visibleAdminSections(result.access)}
    >
      {children}
    </AdminShell>
  );
}

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<div className="nmad-access-check" role="status">Checking administrator access</div>}>
      <ProtectedWorkspace>{children}</ProtectedWorkspace>
    </Suspense>
  );
}
