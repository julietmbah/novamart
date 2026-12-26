"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { analyticsPeriods, type AnalyticsPeriod } from "@/lib/admin/analytics/analytics";

export default function AnalyticsControls({ days }: {days: AnalyticsPeriod}) {
  const router = useRouter();
  const [pending,startTransition] = useTransition();
  return <div className="nmad-analytics-controls">
    <nav className="nmad-period-selector" aria-label="Dashboard date range">
      {analyticsPeriods.map(period => <Link key={period} href={`/admin?days=${period}`} scroll={false} prefetch={false} aria-current={days===period?"page":undefined} className={days===period?"is-active":undefined}>{period} days</Link>)}
    </nav>
    <button type="button" className="nmad-analytics-refresh" disabled={pending} aria-busy={pending} onClick={()=>startTransition(()=>router.refresh())}><RefreshCw size={16} className={pending?"nmad-spin":undefined} aria-hidden="true"/>{pending?"Refreshing":"Refresh"}</button>
  </div>;
}
