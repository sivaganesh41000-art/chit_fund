import {
  getCustomer,
  listCustomers,
  listGroups,
  listMemberships,
  listPayments,
  listUsers,
  type Customer,
  type Group,
} from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { memberDues, monthsDue, monthsFullyPaid, type GroupSchedule } from "@/lib/dues";
import type { PaymentMode } from "@/lib/rules";
import type { PaymentStatus } from "@/types";

export interface CustomerGroupRow {
  membershipId: string;
  groupId: string;
  groupName: string;
  groupStatus: Group["status"];
  ticketNo: number;
  hasWon: boolean;
  installment: number;
  paidTotal: number;
  /** Whole installments covered by PaidTotal vs installments due so far. */
  monthsPaid: number;
  monthsDue: number;
  durationMonths: number;
  outstanding: number;
  overdueAmount: number;
  daysOverdue: number;
  status: PaymentStatus;
  /** Only mistakes can be removed: no payments and no auction win. */
  removable: boolean;
  schedule: GroupSchedule;
}

export interface CustomerPaymentRow {
  id: string;
  receiptNo: string;
  paidOn: string;
  amount: number;
  mode: PaymentMode;
  reference?: string;
  monthNo: number;
  groupName: string;
  recordedBy?: string;
}

export interface JoinableGroup {
  id: string;
  name: string;
  memberCount: number;
  memberLimit: number;
  monthlyInstallment: number;
  /** Set when the customer is already in this group (the "no duplicates" rule). */
  alreadyTicket?: number;
}

export interface CustomerProfile {
  customer: Customer;
  groups: CustomerGroupRow[];
  totals: { outstanding: number; overdue: number; paid: number };
  payments: CustomerPaymentRow[];
  /** Active groups with their fill level, for "Add to a group". */
  joinable: JoinableGroup[];
}

export async function getCustomerProfile(id: string, today = todayISO()): Promise<CustomerProfile | null> {
  const customer = await getCustomer(id);
  if (!customer) return null;

  const [groups, memberships, payments, users] = await Promise.all([
    listGroups(),
    listMemberships(),
    listPayments({ customerId: id }),
    listUsers(),
  ]);
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const userName = new Map(users.map((u) => [u.id, u.name]));
  const mine = memberships.filter((m) => m.customerId === id);

  const rows: CustomerGroupRow[] = mine
    .flatMap((m) => {
      const group = groupById.get(m.groupId);
      if (!group) return [];
      const dues = memberDues(group, m.paidTotal, today);
      return [
        {
          membershipId: m.id,
          groupId: group.id,
          groupName: group.name,
          groupStatus: group.status,
          ticketNo: m.ticketNo,
          hasWon: m.hasWonAuction,
          installment: group.monthlyInstallment,
          paidTotal: m.paidTotal,
          monthsPaid: monthsFullyPaid(group, m.paidTotal),
          monthsDue: monthsDue(group, today),
          durationMonths: group.durationMonths,
          outstanding: dues.outstanding,
          overdueAmount: dues.overdueAmount,
          daysOverdue: dues.daysOverdue,
          status: dues.status,
          removable: m.paidTotal === 0 && !m.hasWonAuction,
          schedule: {
            startDate: group.startDate,
            dueDay: group.dueDay,
            graceDays: group.graceDays,
            durationMonths: group.durationMonths,
            monthlyInstallment: group.monthlyInstallment,
            dividends: group.dividends,
          },
        },
      ];
    })
    // Most urgent first.
    .sort((a, b) => b.overdueAmount - a.overdueAmount || b.outstanding - a.outstanding || a.groupName.localeCompare(b.groupName));

  const counts = new Map<string, number>();
  for (const m of memberships) counts.set(m.groupId, (counts.get(m.groupId) ?? 0) + 1);
  const ticketIn = new Map(mine.map((m) => [m.groupId, m.ticketNo]));

  return {
    customer,
    groups: rows,
    totals: {
      outstanding: rows.reduce((s, r) => s + r.outstanding, 0),
      overdue: rows.reduce((s, r) => s + r.overdueAmount, 0),
      paid: rows.reduce((s, r) => s + r.paidTotal, 0),
    },
    payments: payments.map((p) => ({
      id: p.id,
      receiptNo: p.receiptNo,
      paidOn: p.paidOn,
      amount: p.amount,
      mode: p.mode,
      reference: p.reference,
      monthNo: p.monthNo,
      groupName: groupById.get(p.groupId)?.name ?? "Unknown group",
      recordedBy: p.recordedById ? userName.get(p.recordedById) : undefined,
    })),
    joinable: groups
      .filter((g) => g.status === "Active")
      .map((g) => ({
        id: g.id,
        name: g.name,
        memberCount: counts.get(g.id) ?? 0,
        memberLimit: g.memberLimit,
        monthlyInstallment: g.monthlyInstallment,
        alreadyTicket: ticketIn.get(g.id),
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** Lightweight list used to warn about same-name customers when adding a new one. */
export async function getCustomerNameIndex() {
  return (await listCustomers()).map((c) => ({ id: c.id, name: c.name, area: c.area, phoneEnd: c.phone.slice(-4) }));
}
