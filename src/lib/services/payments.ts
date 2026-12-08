import { getPayment, listCustomers, listGroups, listMemberships, listPayments, listUsers } from "@/lib/db";
import { startOfMonth, todayISO } from "@/lib/dates";
import { memberDues } from "@/lib/dues";
import type { ReceiptData } from "@/lib/receipt";
import type { PaymentMode } from "@/lib/rules";

/** Receipt for one payment, with the member's balance as it stands now. */
export async function getReceipt(paymentId: string, today = todayISO()): Promise<ReceiptData | null> {
  const payment = await getPayment(paymentId);
  if (!payment) return null;
  const [memberships, customers, groups, users] = await Promise.all([listMemberships(), listCustomers(), listGroups(), listUsers()]);
  const member = memberships.find((m) => m.id === payment.membershipId);
  const customer = customers.find((c) => c.id === payment.customerId);
  const group = groups.find((g) => g.id === payment.groupId);
  return {
    paymentId: payment.id,
    receiptNo: payment.receiptNo,
    paidOn: payment.paidOn,
    amount: payment.amount,
    mode: payment.mode,
    reference: payment.reference,
    monthNo: payment.monthNo,
    monthTo: payment.monthTo,
    customerName: customer?.name ?? "Unknown customer",
    customerPhone: customer?.phone ?? "",
    groupName: group?.name ?? "Unknown group",
    ticketNo: member?.ticketNo ?? 0,
    installment: group?.monthlyInstallment ?? 0,
    balanceDue: member && group ? memberDues(group, member.paidTotal, today).outstanding : 0,
    recordedBy: payment.recordedById ? users.find((u) => u.id === payment.recordedById)?.name : undefined,
  };
}

export interface PaymentRow {
  id: string;
  receiptNo: string;
  paidOn: string;
  createdAt: string;
  amount: number;
  mode: PaymentMode;
  monthNo: number;
  customerId: string;
  customerName: string;
  groupName: string;
  recordedBy?: string;
}

export interface PaymentsOverview {
  today: { total: number; count: number; byMode: Record<PaymentMode, number> };
  month: { total: number; count: number };
  /** This month's payments, newest first. */
  recent: PaymentRow[];
}

export async function getPaymentsOverview(today = todayISO()): Promise<PaymentsOverview> {
  const [payments, customers, groups, users] = await Promise.all([
    listPayments({ from: startOfMonth(today), to: today }),
    listCustomers(),
    listGroups(),
    listUsers(),
  ]);
  const customerName = new Map(customers.map((c) => [c.id, c.name]));
  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  const userName = new Map(users.map((u) => [u.id, u.name]));

  const recent = payments
    .map((p) => ({
      id: p.id,
      receiptNo: p.receiptNo,
      paidOn: p.paidOn,
      createdAt: p.createdAt,
      amount: p.amount,
      mode: p.mode,
      monthNo: p.monthNo,
      customerId: p.customerId,
      customerName: customerName.get(p.customerId) ?? "Unknown customer",
      groupName: groupName.get(p.groupId) ?? "Unknown group",
      recordedBy: p.recordedById ? userName.get(p.recordedById) : undefined,
    }))
    .sort((a, b) => b.paidOn.localeCompare(a.paidOn) || b.createdAt.localeCompare(a.createdAt));

  const todays = recent.filter((p) => p.paidOn === today);
  const byMode: Record<PaymentMode, number> = { Cash: 0, UPI: 0, Bank: 0 };
  for (const p of todays) byMode[p.mode] += p.amount;

  return {
    today: { total: todays.reduce((s, p) => s + p.amount, 0), count: todays.length, byMode },
    month: { total: recent.reduce((s, p) => s + p.amount, 0), count: recent.length },
    recent,
  };
}
