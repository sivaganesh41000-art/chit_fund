import { listAuctions, listCustomers, listGroups, listMemberships, listPayments, listUsers } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { buildOverdueReport } from "@/lib/notify/overdue";
import {
  auctionHistory,
  collectionReport,
  customerStatement,
  defaultersReport,
  monthlySummary,
  monthRange,
  type ReportRecords,
} from "@/lib/reports/build";
import { getCustomerProfile } from "./customers";
import { getDashboard } from "./dashboard";

/** Reports read the cached reference tables; only the monthly summary queries payments. */

async function records(): Promise<ReportRecords> {
  const [groups, memberships, customers, auctions, users] = await Promise.all([
    listGroups(),
    listMemberships(),
    listCustomers(),
    listAuctions(),
    listUsers(),
  ]);
  return { groups, memberships, customers, auctions, users: users.map((u) => ({ id: u.id, name: u.name })) };
}

export interface GroupChip {
  id: string;
  name: string;
  status: "Active" | "Completed";
  /** Shown next to the name, e.g. overdue members or auctions. */
  count?: number;
}

const byStatusThenName = (a: GroupChip, b: GroupChip) =>
  (a.status === b.status ? 0 : a.status === "Active" ? -1 : 1) || a.name.localeCompare(b.name);

/** Figures for the cards on /reports. */
export async function getReportsHome(today = todayISO()) {
  const [{ stats }, auctions] = await Promise.all([getDashboard(today), listAuctions()]);
  return { stats, auctionCount: auctions.length };
}

export async function getCollectionReport(groupId: string | undefined, today = todayISO()) {
  const r = await records();
  const groups: GroupChip[] = r.groups.map((g) => ({ id: g.id, name: g.name, status: g.status })).sort(byStatusThenName);
  const report = groupId ? collectionReport(r, groupId, today, new Date().toISOString()) : null;
  return { groups, report };
}

export async function getDefaultersReport(groupId: string | undefined, today = todayISO()) {
  const r = await records();
  const overdue = buildOverdueReport(r, today);
  const groups: GroupChip[] = overdue.groups
    .map((g) => ({ id: g.groupId, name: g.groupName, status: "Active" as const, count: g.members.length }))
    .sort(byStatusThenName);
  const valid = groupId && groups.some((g) => g.id === groupId) ? groupId : undefined;
  return { groups, groupId: valid, doc: defaultersReport(r, today, new Date().toISOString(), valid) };
}

export async function getCustomerStatement(customerId: string, today = todayISO()) {
  const profile = await getCustomerProfile(customerId, today);
  if (!profile) return null;
  return { customer: profile.customer, doc: customerStatement(profile, today, new Date().toISOString()) };
}

export async function getMonthlySummary(month: string, today = todayISO()) {
  const { from, to } = monthRange(month);
  const [r, payments] = await Promise.all([records(), listPayments({ from, to })]);
  const earliest = r.groups.reduce((min, g) => (g.startDate < min ? g.startDate : min), today).slice(0, 7);
  return { earliest, summary: monthlySummary(r, payments, month, today, new Date().toISOString()) };
}

export async function getAuctionHistory(groupId: string | undefined, today = todayISO()) {
  const r = await records();
  const counts = new Map<string, number>();
  for (const a of r.auctions) counts.set(a.groupId, (counts.get(a.groupId) ?? 0) + 1);
  const groups: GroupChip[] = r.groups
    .filter((g) => counts.has(g.id))
    .map((g) => ({ id: g.id, name: g.name, status: g.status, count: counts.get(g.id) }))
    .sort(byStatusThenName);
  const valid = groupId && groups.some((g) => g.id === groupId) ? groupId : undefined;
  return { groups, groupId: valid, doc: auctionHistory(r, today, new Date().toISOString(), valid) };
}
