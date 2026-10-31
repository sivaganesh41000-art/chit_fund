import {
  listAuctions,
  listCustomers,
  listGroups,
  listMemberships,
  listUsers,
  type Auction,
  type Group,
  type Membership,
} from "@/lib/db";
import type { AuctionEntry } from "@/lib/auction";
import { todayISO } from "@/lib/dates";
import {
  currentMonthCollectionPercent,
  currentMonthNo,
  dueDateForMonth,
  memberDues,
  monthCellStatus,
  monthsDue,
} from "@/lib/dues";
import type { GroupSummary, PaymentStatus } from "@/types";

/** Card data for one group (dashboard + groups list). */
export function summarizeGroup(
  group: Group,
  members: Membership[],
  auctions: Auction[],
  customerName: Map<string, string>,
  today: string,
): GroupSummary {
  let overdueCount = 0;
  let overdueAmount = 0;
  for (const m of members) {
    const { overdueAmount: owed } = memberDues(group, m.paidTotal, today);
    if (owed > 0) {
      overdueCount++;
      overdueAmount += owed;
    }
  }
  const last = auctions.reduce<Auction | undefined>((a, b) => (!a || b.monthNo > a.monthNo ? b : a), undefined);
  const winner = last && members.find((m) => m.id === last.winnerMembershipId);
  return {
    id: group.id,
    name: group.name,
    chitValue: group.chitValue,
    memberCount: members.length,
    memberLimit: group.memberLimit,
    currentMonth: currentMonthNo(group, today),
    durationMonths: group.durationMonths,
    collectionPercent: currentMonthCollectionPercent(group, members.map((m) => m.paidTotal), today),
    overdueCount,
    overdueAmount,
    lastWinner: winner ? customerName.get(winner.customerId) : undefined,
    status: group.status,
    startDate: group.startDate,
    monthlyInstallment: group.monthlyInstallment,
  };
}

function groupBy<T>(items: T[], key: (item: T) => string) {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const list = map.get(key(item)) ?? [];
    list.push(item);
    map.set(key(item), list);
  }
  return map;
}

export async function getGroupList(today = todayISO()): Promise<GroupSummary[]> {
  const [groups, memberships, auctions, customers] = await Promise.all([
    listGroups(),
    listMemberships(),
    listAuctions(),
    listCustomers(),
  ]);
  const names = new Map(customers.map((c) => [c.id, c.name]));
  const membersByGroup = groupBy(memberships, (m) => m.groupId);
  const auctionsByGroup = groupBy(auctions, (a) => a.groupId);
  return groups.map((g) =>
    summarizeGroup(g, membersByGroup.get(g.id) ?? [], auctionsByGroup.get(g.id) ?? [], names, today),
  );
}

export interface MemberRow {
  membershipId: string;
  customerId: string;
  name: string;
  phone: string;
  area?: string;
  ticketNo: number;
  hasWon: boolean;
  paidTotal: number;
  status: PaymentStatus;
  outstanding: number;
  overdueAmount: number;
  daysOverdue: number;
  /** One status per month of the group, for the payment grid. */
  cells: PaymentStatus[];
}

export interface GroupDetail {
  group: Group;
  summary: GroupSummary;
  members: MemberRow[];
  /** Newest first. */
  auctions: AuctionEntry[];
  monthsDue: number;
  /** Column headers for the payment grid: month number, short month name and due date. */
  months: { no: number; label: string; due: string }[];
  /** Money terms are frozen once any payment exists (see FINANCIAL_TERMS). */
  termsLocked: boolean;
}

const shortMonth = new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "UTC" });

export async function getGroupDetail(id: string, today = todayISO()): Promise<GroupDetail | null> {
  const [groups, memberships, auctions, customers, users] = await Promise.all([
    listGroups(),
    listMemberships(),
    listAuctions(),
    listCustomers(),
    listUsers(),
  ]);
  const group = groups.find((g) => g.id === id);
  if (!group) return null;

  const members = memberships.filter((m) => m.groupId === id).sort((a, b) => a.ticketNo - b.ticketNo);
  const groupAuctions = auctions.filter((a) => a.groupId === id).sort((a, b) => b.monthNo - a.monthNo);
  const customersById = new Map(customers.map((c) => [c.id, c]));
  const names = new Map(customers.map((c) => [c.id, c.name]));
  const userNames = new Map(users.map((u) => [u.id, u.name]));
  const months = Array.from({ length: group.durationMonths }, (_, i) => i + 1);

  const rows: MemberRow[] = members.map((m) => {
    const customer = customersById.get(m.customerId);
    const dues = memberDues(group, m.paidTotal, today);
    return {
      membershipId: m.id,
      customerId: m.customerId,
      name: customer?.name ?? "Unknown customer",
      phone: customer?.phone ?? "",
      area: customer?.area,
      ticketNo: m.ticketNo,
      hasWon: m.hasWonAuction,
      paidTotal: m.paidTotal,
      status: dues.status,
      outstanding: dues.outstanding,
      overdueAmount: dues.overdueAmount,
      daysOverdue: dues.daysOverdue,
      cells: months.map((n) => monthCellStatus(group, m.paidTotal, n, today)),
    };
  });

  const ticketByMembership = new Map(members.map((m) => [m.id, m]));
  return {
    group,
    summary: summarizeGroup(group, members, groupAuctions, names, today),
    members: rows,
    auctions: groupAuctions.map((a) => {
      const winner = ticketByMembership.get(a.winnerMembershipId);
      return {
        id: a.id,
        monthNo: a.monthNo,
        winnerMembershipId: a.winnerMembershipId,
        winnerCustomerId: winner?.customerId,
        winnerName: winner ? (names.get(winner.customerId) ?? "Unknown") : "Unknown",
        ticketNo: winner?.ticketNo ?? 0,
        bidDiscount: a.bidDiscount,
        prizeAmountPaid: a.prizeAmountPaid,
        commission: a.commission,
        dividend: a.dividend,
        auctionDate: a.auctionDate,
        notes: a.notes,
        enteredBy: a.enteredById ? userNames.get(a.enteredById) : undefined,
      };
    }),
    monthsDue: monthsDue(group, today),
    months: months.map((no) => {
      const due = dueDateForMonth(group, no);
      return { no, due, label: shortMonth.format(new Date(`${due}T00:00:00Z`)) };
    }),
    termsLocked: members.some((m) => m.paidTotal > 0),
  };
}

export interface CustomerOption {
  id: string;
  name: string;
  phone: string;
  area?: string;
  /** Groups this customer is already in, so the owner sees overlaps while picking. */
  groups: { id: string; name: string }[];
}

export async function getCustomerOptions(): Promise<CustomerOption[]> {
  const [customers, memberships, groups] = await Promise.all([listCustomers(), listMemberships(), listGroups()]);
  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  const byCustomer = groupBy(memberships, (m) => m.customerId);
  return customers.map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    area: c.area,
    groups: (byCustomer.get(c.id) ?? []).map((m) => ({ id: m.groupId, name: groupName.get(m.groupId) ?? "Unknown group" })),
  }));
}
