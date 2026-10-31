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
import type { DashboardStats, GroupSummary, PendingDue } from "@/types";
import { summarizeGroup } from "./groups";

export interface DashboardData {
  stats: DashboardStats;
  groups: GroupSummary[];
  pending: PendingDue[];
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
  const summaries: GroupSummary[] = [];

  for (const group of activeGroups) {
    const members = membersByGroup.get(group.id) ?? [];
    const monthNo = currentMonthNo(group, today);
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
        });
      }
    }
    summaries.push(summarizeGroup(group, members, auctionsByGroup.get(group.id) ?? [], customerName, today));
  }

  pending.sort(
    (a, b) => statusRank[a.status] - statusRank[b.status] || b.daysOverdue - a.daysOverdue || b.amount - a.amount,
  );
  summaries.sort((a, b) => b.overdueCount - a.overdueCount || a.name.localeCompare(b.name));

  return {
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
