import { connection } from "next/server";
import { redirect } from "next/navigation";
import AdminOverview from "@/components/admin/admin-overview";
import { getAdminAccess } from "@/lib/admin/server";
import { visibleAdminSections } from "@/lib/admin/navigation";

export default async function Page() {
  await connection();
  const result = await getAdminAccess();
  if (result.status === "anonymous") redirect("/admin/login");
  if (result.status === "denied") redirect("/admin/access-denied");
  return <AdminOverview access={result.access} email={result.email} sections={visibleAdminSections(result.access)} />;
}
