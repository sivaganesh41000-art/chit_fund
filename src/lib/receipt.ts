import { monthRangeLabel } from "./dues";
import { formatDate, formatINR, formatPhone } from "./format";
import type { PaymentMode } from "./rules";

export const BUSINESS_NAME = "ChitFund";

/** Everything printed on a payment receipt. Safe to send to the browser. */
export interface ReceiptData {
  paymentId: string;
  receiptNo: string;
  paidOn: string;
  amount: number;
  mode: PaymentMode;
  reference?: string;
  monthNo: number;
  monthTo: number;
  customerName: string;
  customerPhone: string;
  groupName: string;
  ticketNo: number;
  installment: number;
  /** Still due after this payment (as of when the receipt is viewed). */
  balanceDue: number;
  recordedBy?: string;
}

/** Plain-text receipt for WhatsApp / SMS. */
export function receiptText(r: ReceiptData) {
  const lines = [
    `*${BUSINESS_NAME} — Payment Receipt*`,
    `Receipt: ${r.receiptNo}`,
    `Date: ${formatDate(r.paidOn)}`,
    "",
    `Name: ${r.customerName} (${formatPhone(r.customerPhone)})`,
    `Group: ${r.groupName} · Ticket #${r.ticketNo}`,
    `For: ${monthRangeLabel(r.monthNo, r.monthTo)}`,
    `Amount received: *${formatINR(r.amount)}* (${r.mode}${r.reference ? `, ref ${r.reference}` : ""})`,
    r.balanceDue > 0 ? `Balance due: ${formatINR(r.balanceDue)}` : "Balance due: ₹0 — fully paid up to date ✅",
  ];
  if (r.recordedBy) lines.push(`Received by: ${r.recordedBy}`);
  lines.push("", "Thank you!");
  return lines.join("\n");
}
