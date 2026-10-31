import { listCustomers, listGroups, listMemberships } from "@/lib/db";
import { cached, REFERENCE_TTL_MS } from "@/lib/db/cache";
import { todayISO } from "@/lib/dates";
import { memberDues, monthsDue, monthsFullyPaid, type GroupSchedule } from "@/lib/dues";
import { matchScore, normalizeQuery } from "@/lib/search";
import type { PaymentStatus } from "@/types";

export interface SearchGroup {
  membershipId: string;
  paidTotal: number;
  /** For starting a payment straight from a search result. */
  schedule: GroupSchedule;
  groupId: string;
  groupName: string;
  ticketNo: number;
  monthsPaid: number;
  monthsDue: number;
  durationMonths: number;
  outstanding: number;
  overdueAmount: number;
  hasWon: boolean;
  status: PaymentStatus;
}

export interface SearchResult {
  id: string;
  name: string;
  phone: string;
  area?: string;
  /** How many other customers share this exact name (show phone + area prominently). */
  sameNameCount: number;
  groups: SearchGroup[];
  totalOutstanding: number;
  totalOverdue: number;
}

export type SearchFilter = "all" | "dues" | "multi";

export const PAGE_SIZE = 25;

/**
 * One entry per customer with every group they're in and what they owe. Rebuilt at most
 * every couple of minutes from the cached tables, and cleared whenever a customer,
 * membership or group changes — so typing never waits on the database.
 */
function getSearchIndex(today: string): Promise<SearchResult[]> {
  return cached(`search:index:${today}`, ["customers", "memberships", "groups"], REFERENCE_TTL_MS, async () => {
    const [customers, memberships, groups] = await Promise.all([listCustomers(), listMemberships(), listGroups()]);
    const groupById = new Map(groups.map((g) => [g.id, g]));
    const byCustomer = new Map<string, SearchGroup[]>();
    for (const m of memberships) {
      const group = groupById.get(m.groupId);
      if (!group) continue;
      const dues = memberDues(group, m.paidTotal, today);
      const list = byCustomer.get(m.customerId) ?? [];
      list.push({
        membershipId: m.id,
        paidTotal: m.paidTotal,
        schedule: {
          startDate: group.startDate,
          dueDay: group.dueDay,
          graceDays: group.graceDays,
          durationMonths: group.durationMonths,
          monthlyInstallment: group.monthlyInstallment,
          dividends: group.dividends,
        },
        groupId: group.id,
        groupName: group.name,
        ticketNo: m.ticketNo,
        monthsPaid: monthsFullyPaid(group, m.paidTotal),
        monthsDue: monthsDue(group, today),
        durationMonths: group.durationMonths,
        outstanding: dues.outstanding,
        overdueAmount: dues.overdueAmount,
        hasWon: m.hasWonAuction,
        status: dues.status,
      });
      byCustomer.set(m.customerId, list);
    }

    const nameCounts = new Map<string, number>();
    for (const c of customers) {
      const key = normalizeQuery(c.name);
      nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
    }

    return customers.map((c) => {
      const groupsOf = (byCustomer.get(c.id) ?? []).sort((a, b) => b.overdueAmount - a.overdueAmount || a.groupName.localeCompare(b.groupName));
      return {
        id: c.id,
        name: c.name,
        phone: c.phone,
        area: c.area,
        sameNameCount: (nameCounts.get(normalizeQuery(c.name)) ?? 1) - 1,
        groups: groupsOf,
        totalOutstanding: groupsOf.reduce((s, g) => s + g.outstanding, 0),
        totalOverdue: groupsOf.reduce((s, g) => s + g.overdueAmount, 0),
      };
    });
  });
}

export interface SearchPage {
  results: SearchResult[];
  total: number;
  hasMore: boolean;
}

/**
 * Typed text → best matches first. With no text, the list is a directory that puts the
 * most overdue customers on top (who to chase today).
 */
export async function searchCustomers({
  q = "",
  filter = "all",
  offset = 0,
  limit = PAGE_SIZE,
  today = todayISO(),
}: {
  q?: string;
  filter?: SearchFilter;
  offset?: number;
  limit?: number;
  today?: string;
}): Promise<SearchPage> {
  const index = await getSearchIndex(today);
  const query = normalizeQuery(q);

  const matched = index
    .filter((c) => (filter === "dues" ? c.totalOutstanding > 0 : filter === "multi" ? c.groups.length >= 2 : true))
    .map((c) => ({ c, score: matchScore(c, query) }))
    .filter((x) => x.score > 0)
    .sort((a, b) =>
      query
        ? b.score - a.score || a.c.name.localeCompare(b.c.name)
        : b.c.totalOverdue - a.c.totalOverdue || b.c.totalOutstanding - a.c.totalOutstanding || a.c.name.localeCompare(b.c.name),
    )
    .map((x) => x.c);

  const start = Math.max(0, offset);
  const results = matched.slice(start, start + limit);
  return { results, total: matched.length, hasMore: start + limit < matched.length };
}
