import { can, type AdminAccess } from "../auth/access";

export const analyticsPeriods = [7, 30, 90] as const;
export type AnalyticsPeriod = typeof analyticsPeriods[number];
export const orderStatuses = ["pending_payment", "confirmed", "processing", "shipped", "delivered", "cancelled", "expired"] as const;
export const paymentStatuses = ["unpaid", "paid", "refunded", "partially_refunded", "review_required"] as const;
export const transactionStatuses = ["pending", "initialized", "success", "failed", "abandoned", "review_required", "refunded", "partially_refunded"] as const;

export type DayPoint = { date: string; amountKobo: string };
export type PaymentSummary = { confirmedSalesKobo: string; confirmedOrders: number; reviewRequired: number; daily: DayPoint[] };
export type OrderSummary = { total: number; paid: number; pendingPayment: number; confirmed: number; processing: number; shipped: number; delivered: number; cancelled: number; expired: number };
export type CustomerSummary = { total: number; newInPeriod: number };
export type ProductSummary = { active: number };
export type InventorySummary = { activeSkus: number; lowStock: number; outOfStock: number };
export type RecentOrder = { reference: string; createdAt: string; status: typeof orderStatuses[number]; paymentStatus: typeof paymentStatuses[number]; amountKobo: string };
export type RecentTransaction = { reference: string; orderReference: string; createdAt: string; status: typeof transactionStatuses[number]; amountKobo: string };
export type StockAlert = { name: string; sku: string; variant: boolean; available: number; threshold: number };
export type AdminAnalytics = {
  days: AnalyticsPeriod; startDate: string; endDate: string; asOf: string;
  timezone: "Africa/Lagos"; currency: "NGN"; paymentMode: "test";
  payments: PaymentSummary | null; orders: OrderSummary | null; customers: CustomerSummary | null;
  products: ProductSummary | null; inventory: InventorySummary | null;
  recentOrders: RecentOrder[] | null; recentTransactions: RecentTransaction[] | null; stockAlerts: StockAlert[] | null;
};

export function parseAnalyticsPeriod(value: string | string[] | undefined): AnalyticsPeriod {
  return value === "7" ? 7 : value === "90" ? 90 : 30;
}

export function analyticsScopes(access: AdminAccess) {
  const reports = can(access, "reports.read");
  const orderDetails = can(access, "orders.read") || can(access, "orders.manage");
  const paymentDetails = can(access, "payments.manage");
  const stockDetails = can(access, "inventory.manage") || can(access, "products.manage");
  return {
    payments: reports || paymentDetails,
    orders: reports || orderDetails,
    customers: reports || can(access, "customers.read"),
    products: reports || stockDetails,
    inventory: reports || stockDetails,
    recentOrders: orderDetails,
    recentTransactions: paymentDetails,
    stockAlerts: stockDetails,
  };
}

const invalid = (): never => { throw new Error("Invalid administrator analytics response"); };
function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  const row = value as Record<string, unknown>;
  if (Object.keys(row).length !== keys.length || !keys.every(key => Object.hasOwn(row, key))) return invalid();
  return row;
}
function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) return invalid();
  return value;
}
function money(value: unknown): string {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]{0,39})$/.test(value)) return invalid();
  return value;
}
function string(value: unknown, max = 200): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) return invalid();
  return value;
}
function date(value: unknown): string {
  const s = string(value, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return invalid();
  const d = new Date(s + "T00:00:00Z");
  if (!Number.isFinite(d.valueOf()) || d.toISOString().slice(0, 10) !== s) return invalid();
  return s;
}
function timestamp(value: unknown): string {
  const s = string(value, 50);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(s) || !Number.isFinite(Date.parse(s))) return invalid();
  return s;
}
function choice<T extends string>(value: unknown, choices: readonly T[]): T {
  if (typeof value !== "string" || !choices.includes(value as T)) return invalid();
  return value as T;
}
function section<T>(value: unknown, allowed: boolean, parse: (value: unknown) => T): T | null {
  if (!allowed) {
    // A malformed or over-broad response cannot leak fields to the dashboard.
    if (value !== null) return invalid();
    return null;
  }
  return parse(value);
}
function list<T>(value: unknown, parse: (item: unknown) => T, max: number): T[] {
  if (!Array.isArray(value) || value.length > max) return invalid();
  return value.map(parse);
}

export function parseAdminAnalytics(value: unknown, days: AnalyticsPeriod, access: AdminAccess): AdminAnalytics {
  if (!can(access, "dashboard.read")) return invalid();
  const fields = ["days","startDate","endDate","asOf","timezone","currency","paymentMode","payments","orders","customers","products","inventory","recentOrders","recentTransactions","stockAlerts"];
  const v = record(value, fields);
  if (v.days !== days || v.timezone !== "Africa/Lagos" || v.currency !== "NGN" || v.paymentMode !== "test") return invalid();
  const startDate = date(v.startDate), endDate = date(v.endDate), asOf = timestamp(v.asOf);
  const startMs = Date.parse(startDate + "T00:00:00Z");
  if (Date.parse(endDate + "T00:00:00Z") - startMs !== (days - 1) * 86400000) return invalid();
  const scope = analyticsScopes(access);
  const payments = section(v.payments, scope.payments, val => {
    const p = record(val, ["confirmedSalesKobo","confirmedOrders","reviewRequired","daily"]);
    const daily = list(p.daily, item => {
      const d = record(item, ["date","amountKobo"]);
      return { date: date(d.date), amountKobo: money(d.amountKobo) };
    }, days);
    const confirmedSalesKobo = money(p.confirmedSalesKobo);
    if (daily.length !== days || daily.some((day, i) => Date.parse(day.date+"T00:00:00Z") !== startMs+i*86400000)
      || daily.reduce((total, point) => total + BigInt(point.amountKobo), BigInt(0)) !== BigInt(confirmedSalesKobo)) return invalid();
    return { confirmedSalesKobo, confirmedOrders: count(p.confirmedOrders), reviewRequired: count(p.reviewRequired), daily };
  });
  const orders = section(v.orders, scope.orders, val => {
    const o = record(val, ["total","paid","pendingPayment","confirmed","processing","shipped","delivered","cancelled","expired"]);
    const data = { total: count(o.total), paid: count(o.paid), pendingPayment: count(o.pendingPayment), confirmed: count(o.confirmed), processing: count(o.processing), shipped: count(o.shipped), delivered: count(o.delivered), cancelled: count(o.cancelled), expired: count(o.expired) };
    if (data.paid > data.total || data.pendingPayment+data.confirmed+data.processing+data.shipped+data.delivered+data.cancelled+data.expired !== data.total) return invalid();
    return data;
  });
  const customers = section(v.customers, scope.customers, val => {
    const c = record(val, ["total","newInPeriod"]);
    const total = count(c.total), newInPeriod = count(c.newInPeriod);
    if (newInPeriod > total) return invalid();
    return {total,newInPeriod};
  });
  const products = section(v.products, scope.products, val => ({active:count(record(val, ["active"]).active)}));
  const inventory = section(v.inventory, scope.inventory, val => {
    const i = record(val, ["activeSkus","lowStock","outOfStock"]);
    const data = { activeSkus:count(i.activeSkus), lowStock:count(i.lowStock), outOfStock:count(i.outOfStock) };
    if (data.lowStock + data.outOfStock > data.activeSkus) return invalid();
    return data;
  });
  const recentOrders = section(v.recentOrders, scope.recentOrders, val => list(val, item => {
    const o = record(item, ["reference","createdAt","status","paymentStatus","amountKobo"]);
    return { reference:string(o.reference,150), createdAt:timestamp(o.createdAt), status:choice(o.status,orderStatuses), paymentStatus:choice(o.paymentStatus,paymentStatuses), amountKobo:money(o.amountKobo) };
  },8));
  const recentTransactions = section(v.recentTransactions, scope.recentTransactions, val => list(val,item => {
    const p = record(item, ["reference","orderReference","createdAt","status","amountKobo"]);
    return { reference:string(p.reference,150), orderReference:string(p.orderReference,150), createdAt:timestamp(p.createdAt), status:choice(p.status,transactionStatuses), amountKobo:money(p.amountKobo) };
  },8));
  const stockAlerts = section(v.stockAlerts, scope.stockAlerts, val => list(val,item => {
    const a = record(item, ["name","sku","variant","available","threshold"]);
    const available = count(a.available), threshold = count(a.threshold);
    if (typeof a.variant !== "boolean" || available>threshold) return invalid();
    return { name:string(a.name),sku:string(a.sku,200),variant:a.variant,available,threshold };
  },8));
  return {days,startDate,endDate,asOf,timezone:"Africa/Lagos",currency:"NGN",paymentMode:"test",payments,orders,customers,products,inventory,recentOrders,recentTransactions,stockAlerts};
}

export function formatAnalyticsMoney(kobo: string): string {
  const value = BigInt(kobo), hundred = BigInt(100);
  return "₦" + new Intl.NumberFormat("en-NG", {maximumFractionDigits:0}).format(value/hundred) + "." + String(value%hundred).padStart(2,"0");
}
export const formatAnalyticsCount = (value: number) => new Intl.NumberFormat("en-NG").format(value);
export function formatAnalyticsDay(value: string): string {
  return new Intl.DateTimeFormat("en-NG",{timeZone:"UTC",day:"numeric",month:"short"}).format(new Date(value+"T00:00:00Z"));
}
export function formatAnalyticsTime(value: string): string {
  return new Intl.DateTimeFormat("en-NG",{timeZone:"Africa/Lagos",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(value));
}
export function groupTrend(points: DayPoint[]) {
  const size = points.length > 14 ? 7 : 1;
  const groups: {start:string;end:string;amountKobo:string}[] = [];
  for(let i=0;i<points.length;i+=size) {
    const group = points.slice(i,i+size);
    groups.push({start:group[0].date,end:group[group.length-1].date,amountKobo:group.reduce((t,p)=>t+BigInt(p.amountKobo),BigInt(0)).toString()});
  }
  return groups;
}
export function relativeAmount(value: string, maximum: string): number {
  const max = BigInt(maximum);
  return max === BigInt(0) ? 0 : Number(BigInt(value)*BigInt(10000)/max);
}
