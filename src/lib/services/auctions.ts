import { listAuctions, listCustomers, listGroups, listMemberships } from "@/lib/db";
import { nextAuctionMonth } from "@/lib/auction";
import { todayISO } from "@/lib/dates";
import { currentMonthNo } from "@/lib/dues";

/** One active group on the "Enter auction" picker. */
export interface AuctionGroupStatus {
  id: string;
  name: string;
  currentMonth: number;
  durationMonths: number;
  /** Month the sheet will suggest, or null when every started month has a result. */
  nextMonth: number | null;
  /** This month's auction hasn't been entered yet (and someone can still win). */
  pending: boolean;
  yetToWin: number;
}

export interface RecentAuction {
  id: string;
  groupId: string;
  groupName: string;
  monthNo: number;
  winnerName: string;
  winnerCustomerId?: string;
  prizeAmountPaid: number;
  auctionDate: string;
}

export async function getAuctionOverview(today = todayISO()) {
  const [groups, memberships, auctions, customers] = await Promise.all([
    listGroups(),
    listMemberships(),
    listAuctions(),
    listCustomers(),
  ]);
  const customerName = new Map(customers.map((c) => [c.id, c.name]));
  const membershipById = new Map(memberships.map((m) => [m.id, m]));
  const groupName = new Map(groups.map((g) => [g.id, g.name]));

  const statuses: AuctionGroupStatus[] = groups
    .filter((g) => g.status === "Active")
    .map((g) => {
      const groupAuctions = auctions.filter((a) => a.groupId === g.id);
      const winners = new Set(groupAuctions.map((a) => a.winnerMembershipId));
      const yetToWin = memberships.filter((m) => m.groupId === g.id && !m.hasWonAuction && !winners.has(m.id)).length;
      const currentMonth = currentMonthNo(g, today);
      const nextMonth = yetToWin > 0 ? nextAuctionMonth({ schedule: g, auctions: groupAuctions }, today) : null;
      return {
        id: g.id,
        name: g.name,
        currentMonth,
        durationMonths: g.durationMonths,
        nextMonth,
        pending: nextMonth !== null && !groupAuctions.some((a) => a.monthNo === currentMonth),
        yetToWin,
      };
    })
    .sort((a, b) => Number(b.pending) - Number(a.pending) || a.name.localeCompare(b.name));

  const recent: RecentAuction[] = [...auctions]
    .sort((a, b) => b.auctionDate.localeCompare(a.auctionDate) || b.monthNo - a.monthNo)
    .slice(0, 8)
    .map((a) => {
      const winner = membershipById.get(a.winnerMembershipId);
      return {
        id: a.id,
        groupId: a.groupId,
        groupName: groupName.get(a.groupId) ?? "Unknown group",
        monthNo: a.monthNo,
        winnerName: winner ? (customerName.get(winner.customerId) ?? "Unknown") : "Unknown",
        winnerCustomerId: winner?.customerId,
        prizeAmountPaid: a.prizeAmountPaid,
        auctionDate: a.auctionDate,
      };
    });

  return { groups: statuses, recent };
}
