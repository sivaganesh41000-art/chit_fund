import { listGroups, listMemberships, listPayments } from "@/lib/db";
import { daysInMonth, todayISO } from "@/lib/dates";
import { amountForMonth, amountThroughMonth, dueDateForMonth } from "@/lib/dues";
import { monthRange } from "@/lib/reports/build";

export interface MonthGroupRow {
  id: string;
  name: string;
  /** Money received from this group in the month. */
  received: number;
  /** Installments that fall due in the month (0 when none does). */
  due: number;
  /** How much of those installments is paid so far. */
  paid: number;
  percent: number;
  payments: number;
}

export interface MonthDashboard {
  month: string;
  /** Everything received in the month, from every group. */
  received: number;
  due: number;
  paid: number;
  percent: number;
  paymentCount: number;
  /** Received on each day of the month, index 0 = the 1st. */
  daily: number[];
  groups: MonthGroupRow[];
  byMode: { mode: string; count: number; amount: number }[];
  /** First month any group started, for the previous-month arrow. */
  earliest: string;
}

const pct = (a: number, b: number) => (b > 0 ? Math.min(Math.round((a / b) * 100), 100) : 0);

/** The overall collection of one calendar month ("YYYY-MM") across every group. */
export async function getMonthDashboard(month: string, today = todayISO()): Promise<MonthDashboard> {
  const { from, to } = monthRange(month);
  const [groups, memberships, payments] = await Promise.all([listGroups(), listMemberships(), listPayments({ from, to })]);

  const year = Number(month.slice(0, 4));
  const daily = Array.from({ length: daysInMonth(year, Number(month.slice(5, 7))) }, () => 0);
  const modes = new Map<string, { count: number; amount: number }>();
  const byGroup = new Map<string, { amount: number; count: number }>();
  let received = 0;

  for (const p of payments) {
    received += p.amount;
    daily[Number(p.paidOn.slice(8, 10)) - 1] += p.amount;
    const m = modes.get(p.mode) ?? { count: 0, amount: 0 };
    m.count += 1;
    m.amount += p.amount;
    modes.set(p.mode, m);
    const g = byGroup.get(p.groupId) ?? { amount: 0, count: 0 };
    g.amount += p.amount;
    g.count += 1;
    byGroup.set(p.groupId, g);
  }

  let dueTotal = 0;
  let paidTotal = 0;
  const rows: MonthGroupRow[] = [];
  for (const g of [...groups].sort((a, b) => a.name.localeCompare(b.name))) {
    const members = memberships.filter((m) => m.groupId === g.id);
    // Which chit month (if any) of this group falls due in this calendar month.
    let n = 0;
    for (let i = 1; i <= g.durationMonths; i++) if (dueDateForMonth(g, i).startsWith(month)) n = i;
    const got = byGroup.get(g.id);
    if (!n && !got) continue;

    const amount = n ? amountForMonth(g, n) : 0;
    const before = n ? amountThroughMonth(g, n - 1) : 0;
    const due = amount * members.length;
    const paid = n ? members.reduce((s, m) => s + Math.min(Math.max(m.paidTotal - before, 0), amount), 0) : 0;
    dueTotal += due;
    paidTotal += paid;
    rows.push({
      id: g.id,
      name: g.name,
      received: got?.amount ?? 0,
      due,
      paid,
      percent: pct(paid, due),
      payments: got?.count ?? 0,
    });
  }
  rows.sort((a, b) => b.received - a.received);

  const earliest = groups.reduce((min, g) => (g.startDate < min ? g.startDate : min), today).slice(0, 7);

  return {
    month,
    received,
    due: dueTotal,
    paid: paidTotal,
    percent: pct(paidTotal, dueTotal),
    paymentCount: payments.length,
    daily,
    groups: rows,
    byMode: [...modes].map(([mode, v]) => ({ mode, ...v })).sort((a, b) => b.amount - a.amount),
    earliest,
  };
}
