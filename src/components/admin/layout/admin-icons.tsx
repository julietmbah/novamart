import {
  LayoutGrid, Package, Layers, Warehouse, ShoppingCart, CreditCard,
  Users, TicketPercent, Truck, Star, BarChart3, ShieldCheck, ClipboardList, Settings,
} from "lucide-react";
import type { AdminIcon } from "@/lib/admin/navigation";

const icons = {
  dashboard: LayoutGrid, products: Package, categories: Layers,
  inventory: Warehouse, orders: ShoppingCart, payments: CreditCard,
  customers: Users, promotions: TicketPercent, shipping: Truck, reviews: Star,
  reports: BarChart3, administrators: ShieldCheck, audit: ClipboardList, settings: Settings,
} satisfies Record<AdminIcon, typeof LayoutGrid>;

export default function AdminSectionIcon({ name, size = 20 }: { name: AdminIcon; size?: number }) {
  const Icon = icons[name];
  return <Icon size={size} strokeWidth={1.8} aria-hidden="true" />;
}
