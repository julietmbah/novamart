import Link from "next/link";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Clock3 } from "lucide-react";
import AdminSectionIcon from "@/components/admin/layout/admin-icons";
import { getAdminAccess } from "@/lib/admin/auth/server";
import { adminSections, canVisitSection } from "@/lib/admin/navigation";

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  await connection();
  const result = await getAdminAccess();
  if (result.status === "anonymous") redirect("/admin/login");
  if (result.status === "mfa_required") redirect("/admin/mfa");
  if (result.status === "denied") redirect("/admin/access-denied");
  const { section: slug } = await params;
  const section = adminSections.find(item => item.slug && item.slug === slug);
  if (!section) notFound();
  // Never rely on the persistent navigation layout for module authorization.
  if (!canVisitSection(result.access, section)) redirect("/admin/access-denied");
  return (
    <>
      <div className="nmad-page-heading">
        <div><h1>{section.title}</h1><p>{section.description}</p></div>
        <span className="nmad-pending-label"><Clock3 size={15} /> {section.phase === "future" ? "Future enhancement" : "Planned"}</span>
      </div>
      <section className="nmad-panel nmad-module-placeholder">
        <span className="nmad-placeholder-icon"><AdminSectionIcon name={section.icon} size={36} /></span>
        <h2>{section.title}</h2>
        <p>{section.phase === "future" ? "This feature is planned for a future release." : "This feature will be introduced in Phase 8, order fulfilment and delivery management."}</p>
        <Link href="/admin" className="nmad-primary-btn"><ArrowLeft size={17} /> Back to dashboard</Link>
      </section>
    </>
  );
}
