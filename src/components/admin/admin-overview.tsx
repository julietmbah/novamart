import Link from "next/link";
import { ArrowRight, Banknote, CheckCircle2, Clock3, ShoppingBag, Users, Package, ShieldCheck, ChartNoAxesCombined } from "lucide-react";
import type { AdminAccess } from "@/lib/admin/access";
import { adminHref, adminRoleLabels, type AdminSection } from "@/lib/admin/navigation";
import AdminSectionIcon from "./admin-icons";

const metrics = [
  { title: "Total revenue", icon: Banknote, color: "revenue" },
  { title: "Total orders", icon: ShoppingBag, color: "orders" },
  { title: "Customers", icon: Users, color: "customers" },
  { title: "Active products", icon: Package, color: "products" },
];

export default function AdminOverview({ access, email, sections }: { access: AdminAccess; email: string; sections: AdminSection[] }) {
  const modules = sections.filter(section => section.slug);
  const allPermissions = access.role === "super_admin" && access.permissions.includes("*");
  const permissionLabel = allPermissions ? "All permissions" : `${access.permissions.length} assigned`;
  return (
    <>
      <div className="nmad-page-heading"><div><h1>Dashboard</h1><p>Welcome to your NovaMart administration workspace.</p></div><span className="nmad-status"><CheckCircle2 size={16} aria-hidden="true" /> Access verified</span></div>
      <section className="nmad-welcome">
        <div className="nmad-welcome-copy"><p className="nmad-welcome-kicker">Store overview</p><h2>Manage your store,<br className="nmad-wide-only" /> all in one place.</h2><p>Your administrator account is active. Explore the workspace and your assigned permissions.</p><a href="#your-access" className="nmad-hero-link">View your access <ArrowRight size={17} aria-hidden="true" /></a></div>
        <div className="nmad-welcome-side"><ShieldCheck size={45} strokeWidth={1.5} aria-hidden="true" /><div><strong>{adminRoleLabels[access.role]}</strong><span>{permissionLabel}</span></div><span className="nmad-welcome-indicator"><span /> Authorized session</span></div>
      </section>
      <section aria-labelledby="performance-title" className="nmad-section">
        <div className="nmad-section-heading"><div><h2 id="performance-title">Store performance</h2><p>Live analytics will be connected in the next phase.</p></div><span className="nmad-pending-label"><Clock3 size={15} aria-hidden="true" /> Pending integration</span></div>
        <div className="nmad-metrics">
          {metrics.map(({ title, icon: Icon, color }) => <div key={title} className="nmad-metric"><div className="nmad-metric-head"><span>{title}</span><span className={`nmad-metric-icon nmad-metric-${color}`}><Icon size={22} strokeWidth={1.8} aria-hidden="true" /></span></div><strong aria-label="Not connected">—</strong><span className="nmad-metric-note">Not connected</span></div>)}
        </div>
      </section>
      <div className="nmad-panels">
        <section className="nmad-panel" aria-labelledby="modules-title">
          <div className="nmad-panel-header"><div><h2 id="modules-title">Store management</h2><p>Modules available to your role.</p></div><span className="nmad-count">{modules.length}</span></div>
          {modules.length ? <div className="nmad-module-grid">{modules.map(section => <Link href={adminHref(section.slug)} key={section.slug} className="nmad-module"><span className="nmad-module-icon"><AdminSectionIcon name={section.icon} /></span><span className="nmad-module-copy"><strong>{section.title}</strong><small>Planned module</small></span><ArrowRight size={16} className="nmad-module-arrow" aria-hidden="true" /></Link>)}</div> : <p className="nmad-empty-inline">Your account has dashboard access only.</p>}
        </section>
        <div className="nmad-aside-panels">
          <section id="your-access" className="nmad-panel nmad-access-panel" aria-labelledby="access-title">
            <div className="nmad-panel-header"><div><h2 id="access-title">Your access</h2><p>Current administrator identity.</p></div><ShieldCheck size={22} className="nmad-access-icon" aria-hidden="true" /></div>
            <dl className="nmad-access-details"><div><dt>Email address</dt><dd>{email}</dd></div><div><dt>Role</dt><dd>{adminRoleLabels[access.role]}</dd></div><div><dt>Permissions</dt><dd>{permissionLabel}</dd></div></dl>
            {!allPermissions && <ul className="nmad-permission-list">{access.permissions.map(permission => <li key={permission}>{permission}</li>)}</ul>}
          </section>
          <section className="nmad-panel nmad-next-panel"><ChartNoAxesCombined size={27} aria-hidden="true" /><h2>Analytics coming next</h2><p>Revenue trends, order activity and customer insights will appear once secure data queries are implemented.</p></section>
        </div>
      </div>
    </>
  );
}
