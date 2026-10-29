import { monthOptions } from "./collect";
import { currentMonthNo, type GroupSchedule } from "./dues";
import { formatDate, formatINR } from "./format";
import { BUSINESS_NAME } from "./receipt";
import type { GroupDetail } from "./services/groups";

/** One recorded auction, as the group's Auctions tab lists it. */
export interface AuctionEntry {
  id: string;
  monthNo: number;
  winnerMembershipId: string;
  winnerCustomerId?: string;
  winnerName: string;
  ticketNo: number;
  bidDiscount: number;
  prizeAmountPaid: number;
  auctionDate: string;
  notes?: string;
  enteredBy?: string;
}

/** A member as the winner picker sees them. */
export interface AuctionMember {
  membershipId: string;
  name: string;
  phone: string;
  ticketNo: number;
  hasWon: boolean;
  overdueAmount: number;
}

/**
 * Everything the "Enter auction result" sheet needs about one group. Built from the
 * group detail on the server (hero button) or the client (Auctions tab).
 */
export interface AuctionGroup {
  groupId: string;
  groupName: string;
  chitValue: number;
  schedule: GroupSchedule;
  members: AuctionMember[];
  auctions: Pick<AuctionEntry, "monthNo" | "winnerMembershipId">[];
}

export function toAuctionGroup({ group, members, auctions }: GroupDetail): AuctionGroup {
  return {
    groupId: group.id,
    groupName: group.name,
    chitValue: group.chitValue,
    schedule: {
      startDate: group.startDate,
      dueDay: group.dueDay,
      graceDays: group.graceDays,
      durationMonths: group.durationMonths,
      monthlyInstallment: group.monthlyInstallment,
    },
    members: members.map((m) => ({
      membershipId: m.membershipId,
      name: m.name,
      phone: m.phone,
      ticketNo: m.ticketNo,
      hasWon: m.hasWon,
      overdueAmount: m.overdueAmount,
    })),
    auctions: auctions.map((a) => ({ monthNo: a.monthNo, winnerMembershipId: a.winnerMembershipId })),
  };
}

/** Last month an auction can be entered for today: the current one, or the next if it's held early. */
export function latestAuctionMonth(schedule: GroupSchedule, today: string) {
  return Math.min(currentMonthNo(schedule, today) + 1, schedule.durationMonths);
}

/**
 * Months the month picker offers: started (or starting next) and without a result yet.
 * When editing, the auction's own month stays available.
 */
export function openMonths(
  g: Pick<AuctionGroup, "schedule" | "auctions">,
  today: string,
  editing?: Pick<AuctionEntry, "monthNo">,
) {
  const taken = new Set(g.auctions.map((a) => a.monthNo));
  if (editing) taken.delete(editing.monthNo);
  const labels = monthOptions(g.schedule);
  return labels.slice(0, latestAuctionMonth(g.schedule, today)).filter((m) => !taken.has(m.no));
}

/**
 * "The next month without an auction": the first open month after the latest result,
 * so a month 1 without an auction (often the foreman's) isn't suggested forever.
 */
export function nextAuctionMonth(g: Pick<AuctionGroup, "schedule" | "auctions">, today: string): number | null {
  const open = openMonths(g, today).map((m) => m.no);
  const latest = Math.max(0, ...g.auctions.map((a) => a.monthNo));
  return open.find((n) => n > latest) ?? open[0] ?? null;
}

/** Members who haven't won yet (plus the current winner when editing). Nobody wins twice. */
export function eligibleWinners(g: AuctionGroup, editing?: Pick<AuctionEntry, "winnerMembershipId">) {
  const won = new Set(g.auctions.map((a) => a.winnerMembershipId));
  return g.members.filter(
    (m) => m.membershipId === editing?.winnerMembershipId || (!m.hasWon && !won.has(m.membershipId)),
  );
}

export function canEnterAuction(g: AuctionGroup, today: string) {
  return nextAuctionMonth(g, today) !== null && eligibleWinners(g).length > 0;
}

/** The usual prize: chit value less the discount the winner bid. */
export function suggestedPrize(chitValue: number, bidDiscount: number) {
  return Math.max(0, chitValue - bidDiscount);
}

/** Announcement for the group's WhatsApp chat. */
export function auctionResultText(r: {
  groupName: string;
  monthLabel: string;
  winnerName: string;
  ticketNo: number;
  bidDiscount: number;
  prizeAmountPaid: number;
  auctionDate: string;
}) {
  return [
    `*${BUSINESS_NAME} — Auction result* 🏆`,
    `${r.groupName} · ${r.monthLabel}`,
    "",
    `Winner: *${r.winnerName}* (Ticket #${r.ticketNo})`,
    `Discount: ${formatINR(r.bidDiscount)}`,
    `Prize amount: *${formatINR(r.prizeAmountPaid)}*`,
    `Auction date: ${formatDate(r.auctionDate)}`,
    "",
    "Congratulations!",
  ].join("\n");
}
