import { orderStatusLabels,paymentStatusLabels,type AdminOrderStatus,type AdminPaymentStatus } from "@/lib/admin/orders/orders";
import styles from "./admin-orders.module.css";

const positive=new Set(["confirmed","delivered","paid"]);
const warning=new Set(["pending_payment","unpaid","review_required","partially_refunded"]);
const negative=new Set(["cancelled","expired","refunded"]);
export default function AdminOrderStatus({value}:{value:AdminOrderStatus|AdminPaymentStatus}){
  const label=value in orderStatusLabels?orderStatusLabels[value as AdminOrderStatus]:paymentStatusLabels[value as AdminPaymentStatus];
  const tone=positive.has(value)?styles.positive:warning.has(value)?styles.warning:negative.has(value)?styles.negative:styles.neutral;
  return <span className={styles.badge+" "+tone}><span className={styles.badgeDot} aria-hidden="true"/>{label}</span>;
}
