import {
  listAuctions,
  listCustomers,
  listGroups,
  listMemberships,
  listPayments,
  type Auction,
  type Membership,
} from "@/lib/db";
import { endOfMonth, startOfMonth, todayISO } from "@/lib/dates";
import { amountForMonth, currentMonthNo, dueDateForMonth, memberDues } from "@/lib/dues";
import type { CalendarDay, DashboardStats, GroupSummary, PendingDue, RecentPayment } from "@/types";
import { summarizeGroup } from "./groups";

export interface DashboardData {
  stats: DashboardStats;
  groups: GroupSummary[];
  pending: PendingDue[];
  /** Members across all active groups. */
  membersTotal: number;
  /** Payments recorded today, newest first. */
  paidToday: RecentPayment[];
  /** The latest payments this month, newest first. */
  recent: RecentPayment[];
  /** Installment due days in the current month. */
  calendar: CalendarDay[];
  /** Overdue members by days late: [1 day, 2 days, 3–4 days, 5+ days]. */
  ageing: [number, number, number, number];
}

const statusRank = { overdue: 0, partial: 1, due: 2 } as const;

export async function getDashboard(today = todayISO()): Promise<DashboardData> {
  const [groups, memberships, customers, auctions, monthPayments] = await Promise.all([
    listGroups(),
    listMemberships(),
    listCustomers(),
    listAuctions(),
    listPayments({ from: startOfMonth(today), to: endOfMonth(today) }),
  ]);

  const activeGroups = groups.filter((g) => g.status === "Active");
  const customerName = new Map(customers.map((c) => [c.id, c.name]));
  const customerPhone = new Map(customers.map((c) => [c.id, c.phone]));
  const membersByGroup = new Map<string, Membership[]>();
  for (const m of memberships) {
    const list = membersByGroup.get(m.groupId) ?? [];
    list.push(m);
    membersByGroup.set(m.groupId, list);
  }
  const auctionsByGroup = new Map<string, Auction[]>();
  for (const a of auctions) {
    const list = auctionsByGroup.get(a.groupId) ?? [];
    list.push(a);
    auctionsByGroup.set(a.groupId, list);
  }

  const thisMonth = today.slice(0, 7);
  let monthExpected = 0;
  const pending: PendingDue[] = [];
  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  const calendarMap = new Map<number, CalendarDay>();
  let membersTotal = 0;
  const summaries: GroupSummary[] = [];

  for (const group of activeGroups) {
    const members = membersByGroup.get(group.id) ?? [];
    membersTotal += members.length;
    const monthNo = currentMonthNo(group, today);
    const schedule = {
      startDate: group.startDate,
      dueDay: group.dueDay,
      graceDays: group.graceDays,
      durationMonths: group.durationMonths,
      monthlyInstallment: group.monthlyInstallment,
      dividends: group.dividends,
    };
    const dueThisMonth = dueDateForMonth(group, monthNo);
    const calendarEntry = dueThisMonth.startsWith(thisMonth)
      ? { id: group.id, name: group.name, unpaid: 0, amount: 0 }
      : null;
    if (dueDateForMonth(group, monthNo).startsWith(thisMonth)) {
      monthExpected += amountForMonth(group, monthNo) * members.length;
    }

    for (const m of members) {
      const dues = memberDues(group, m.paidTotal, today);
      if (dues.outstanding > 0 && (dues.status === "overdue" || dues.status === "partial" || dues.status === "due")) {
        pending.push({
          id: m.id,
          customerId: m.customerId,
          groupId: group.id,
          customerName: customerName.get(m.customerId) ?? "Unknown customer",
          phone: customerPhone.get(m.customerId) ?? "",
          groupName: group.name,
          ticketNo: m.ticketNo,
          amount: dues.outstanding,
          status: dues.status,
          daysOverdue: dues.daysOverdue,
          target: {
            membershipId: m.id,
            customerName: customerName.get(m.customerId) ?? "Unknown customer",
            customerPhone: customerPhone.get(m.customerId) ?? "",
            groupName: group.name,
            ticketNo: m.ticketNo,
            paidTotal: m.paidTotal,
            schedule,
          },
        });
        if (calendarEntry) {
          calendarEntry.unpaid += 1;
          calendarEntry.amount += dues.outstanding;
        }
      }
    }
    if (calendarEntry) {
      const day = Number(dueThisMonth.slice(8, 10));
      const entry = calendarMap.get(day) ?? { day, groups: [] };
      entry.groups.push(calendarEntry);
      calendarMap.set(day, entry);
    }
    summaries.push(summarizeGroup(group, members, auctionsByGroup.get(group.id) ?? [], customerName, today));
  }

  pending.sort(
    (a, b) => statusRank[a.status] - statusRank[b.status] || b.daysOverdue - a.daysOverdue || b.amount - a.amount,
  );
  summaries.sort((a, b) => b.overdueCount - a.overdueCount || a.name.localeCompare(b.name));

  const toRecent = (p: (typeof monthPayments)[number]): RecentPayment => ({
    id: p.id,
    customerId: p.customerId,
    customerName: customerName.get(p.customerId) ?? "Unknown customer",
    groupName: groupName.get(p.groupId) ?? "",
    amount: p.amount,
    paidOn: p.paidOn,
  });
  const newestFirst = [...monthPayments].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const ageing: [number, number, number, number] = [0, 0, 0, 0];
  for (const due of pending) {
    if (due.status !== "overdue") continue;
    ageing[due.daysOverdue <= 1 ? 0 : due.daysOverdue === 2 ? 1 : due.daysOverdue <= 4 ? 2 : 3] += 1;
  }

  return {
    membersTotal,
    paidToday: newestFirst.filter((p) => p.paidOn === today).map(toRecent),
    recent: newestFirst.slice(0, 5).map(toRecent),
    calendar: [...calendarMap.values()].sort((a, b) => a.day - b.day),
    ageing,
    stats: {
      activeGroups: activeGroups.length,
      totalCustomers: customers.length,
      monthCollected: monthPayments.reduce((sum, p) => sum + p.amount, 0),
      monthExpected,
      totalOverdue: summaries.reduce((sum, g) => sum + g.overdueAmount, 0),
      defaulters: summaries.reduce((sum, g) => sum + g.overdueCount, 0),
    },
    groups: summaries,
    pending,
  };
}
