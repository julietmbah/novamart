import { connection } from "next/server";
import { redirect } from "next/navigation";
import AdminOverview from "@/components/admin/admin-overview";
import { getAdminAccess } from "@/lib/admin/server";
import { visibleAdminSections } from "@/lib/admin/navigation";
import { parseAnalyticsPeriod } from "@/lib/admin/analytics";
import { loadAdminAnalytics } from "@/lib/admin/analytics-server";

export default async function Page({searchParams}: {searchParams: Promise<{days?:string|string[]}>}) {
  await connection();
  const result = await getAdminAccess();
  if (result.status === "anonymous") redirect("/admin/login");
  if (result.status === "denied") redirect("/admin/access-denied");
  const days = parseAnalyticsPeriod((await searchParams).days);
  const analytics = await loadAdminAnalytics(result.access, days);
  return <AdminOverview access={result.access} email={result.email} sections={visibleAdminSections(result.access)} days={days} analytics={analytics} />;
}
