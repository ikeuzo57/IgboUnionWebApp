import type { MyPayment } from "@/api/types";
import { PAYMENT_LABELS } from "@/content/member";

// Paid, awaiting approval or reversed, in words as well as colour.
export function PaymentStatus({ payment }: { payment: MyPayment }) {
  const key = payment.reversed ? "reversed" : payment.status;
  const colour = key === "approved" ? "text-brand-green" : key === "pending" ? "text-brand-gold-dark" : "text-brand-red";
  return <span className={`font-semibold ${colour}`}>{PAYMENT_LABELS[key]}</span>;
}
