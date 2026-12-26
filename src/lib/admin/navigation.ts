import { can, type AdminAccess, type AdminRole } from "./auth/access";

export type AdminIcon = "dashboard" | "products" | "categories" | "inventory" | "orders" | "payments" | "customers" | "promotions" | "shipping" | "reviews" | "reports" | "administrators" | "audit" | "settings";
export type AdminSection = {
  slug: string;
  title: string;
  description: string;
  group: "Overview" | "Store management" | "Administration";
  icon: AdminIcon;
  permissions: readonly string[];
  phase?: string;
};

// Navigation is based on the Phase 7.1 database permissions. Future modules
// without a permission grant are visible only to a super administrator.
export const adminSections: readonly AdminSection[] = [
  { slug: "", title: "Dashboard", description: "Your store at a glance.", group: "Overview", icon: "dashboard", permissions: ["dashboard.read"] },
  { slug: "products", title: "Products", description: "Browse product information, catalogue status, pricing and stock.", group: "Store management", icon: "products", permissions: ["products.manage"] },
  { slug: "categories", title: "Categories & brands", description: "Organize the catalogue and maintain brands.", group: "Store management", icon: "categories", permissions: ["products.manage"], phase: "future" },
  { slug: "inventory", title: "Inventory", description: "Manage stock levels and availability.", group: "Store management", icon: "inventory", permissions: ["inventory.manage"], phase: "8" },
  { slug: "orders", title: "Orders", description: "Review customer and guest orders, payment status and delivery details.", group: "Store management", icon: "orders", permissions: ["orders.read", "orders.manage"] },
  { slug: "payments", title: "Payments & refunds", description: "Review payment transactions and authorized refunds.", group: "Store management", icon: "payments", permissions: ["payments.manage"], phase: "future" },
  { slug: "customers", title: "Customers", description: "Review customer accounts and support requests.", group: "Store management", icon: "customers", permissions: ["customers.read"], phase: "future" },
  { slug: "promotions", title: "Promotions & coupons", description: "Manage offers, discounts and promotional codes.", group: "Store management", icon: "promotions", permissions: ["promotions.manage"], phase: "future" },
  { slug: "shipping", title: "Shipping & delivery", description: "Track simulated shipments and delivery progress.", group: "Store management", icon: "shipping", permissions: ["orders.read", "orders.manage"] },
  { slug: "reviews", title: "Reviews & ratings", description: "Review and moderate product feedback.", group: "Store management", icon: "reviews", permissions: ["reviews.manage"], phase: "future" },
  { slug: "administrators", title: "Administrators & roles", description: "Manage administrator access and permissions.", group: "Administration", icon: "administrators", permissions: ["administrators.manage"], phase: "future" },
  { slug: "audit", title: "Audit logs", description: "Review administrator activity and security events.", group: "Administration", icon: "audit", permissions: ["audit.read"], phase: "future" },
  { slug: "reports", title: "Reports", description: "Explore analytics and export authorized reports.", group: "Administration", icon: "reports", permissions: ["reports.read"], phase: "future" },
  { slug: "settings", title: "Store settings", description: "Manage store-wide configuration.", group: "Administration", icon: "settings", permissions: ["settings.manage"], phase: "future" },
];

export const adminRoleLabels: Record<AdminRole, string> = {
  super_admin: "Super Administrator",
  store_admin: "Store Administrator",
  product_manager: "Product Manager",
  order_manager: "Order Manager",
  finance_manager: "Finance Manager",
  customer_support: "Customer Support",
  analyst: "Analyst",
};

export function canVisitSection(access: AdminAccess | null, section: AdminSection): boolean {
  return can(access, "dashboard.read") && section.permissions.some(permission => can(access, permission));
}

export function visibleAdminSections(access: AdminAccess | null): AdminSection[] {
  return adminSections.filter(section => canVisitSection(access, section));
}

export function adminHref(slug: string): string {
  return slug ? `/admin/${slug}` : "/admin";
}
