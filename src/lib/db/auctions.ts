import type { z } from "zod";
import { todayISO } from "@/lib/dates";
import { currentMonthNo, splitDiscount } from "@/lib/dues";
import { auctionInputSchema, type AuctionInput } from "@/lib/validation";
import { cached, invalidate, REFERENCE_TTL_MS } from "./cache";
import { getDriver } from "./connection";
import type { StoredRecord } from "./driver";
import { DomainError, parseInput } from "./errors";
import { linkTo, num, optStr, str } from "./fields";
import { getGroup, writeGroupDividends } from "./groups";
import { toMembership, writeMembership } from "./memberships";
import { AuctionF, GroupF, MembershipF, T } from "./schema";
import type { Auction } from "./types";

const TAG = "auctions";

type AuctionData = z.output<typeof auctionInputSchema>;
/** What the owner may change on a saved auction (the group and "entered by" stay). */
export type AuctionPatch = Partial<Omit<AuctionInput, "groupId" | "enteredById">>;

function toAuction({ id, fields: f }: StoredRecord): Auction {
  return {
    id,
    groupId: str(f[AuctionF.groupId]),
    monthNo: num(f[AuctionF.monthNo]),
    winnerMembershipId: str(f[AuctionF.winnerMembershipId]),
    bidDiscount: num(f[AuctionF.bidDiscount]),
    prizeAmountPaid: num(f[AuctionF.prizeAmountPaid]),
    auctionDate: str(f[AuctionF.auctionDate]),
    notes: optStr(f[AuctionF.notes]),
    enteredById: optStr(f[AuctionF.enteredById]),
    commission: num(f[AuctionF.commission]),
    dividend: num(f[AuctionF.dividend]),
  };
}

const READ_FIELDS = Object.values(AuctionF).filter(
  (f) => f !== AuctionF.group && f !== AuctionF.winner && f !== AuctionF.enteredBy && f !== AuctionF.label,
);

export function listAuctions(): Promise<Auction[]> {
  return cached("auctions:all", [TAG], REFERENCE_TTL_MS, async () => {
    const db = await getDriver();
    return (await db.select(T.auctions, { fields: READ_FIELDS })).map(toAuction);
  });
}

export async function listGroupAuctions(groupId: string) {
  return (await listAuctions()).filter((a) => a.groupId === groupId).sort((a, b) => a.monthNo - b.monthNo);
}

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/**
 * Rules shared by entering and editing an auction, checked against fresh data:
 * one auction per group per month, no month that hasn't started, the winner must be a
 * member of the group who hasn't won before, and the prize can't exceed chit value − discount.
 * `self` is the auction being edited, so it doesn't clash with itself.
 */
async function checkAuction(data: AuctionData, self?: Auction) {
  const db = await getDriver();
  const [group, winnerRow, existing, members] = await Promise.all([
    db.find(T.groups, data.groupId),
    db.find(T.memberships, data.winnerMembershipId),
    db.select(T.auctions, { filter: { field: AuctionF.groupId, eq: data.groupId }, fields: READ_FIELDS }),
    db.select(T.memberships, { filter: { field: MembershipF.groupId, eq: data.groupId }, fields: [MembershipF.groupId] }),
  ]);
  if (!group) throw new DomainError("NOT_FOUND", "Group not found");
  const groupName = str(group.fields[GroupF.name]);
  const duration = num(group.fields[GroupF.durationMonths]);
  const chitValue = num(group.fields[GroupF.chitValue]);
  const startDate = str(group.fields[GroupF.startDate]);
  const others = existing.map(toAuction).filter((a) => a.id !== self?.id);
  const today = todayISO();

  if (data.monthNo > duration) {
    throw new DomainError("VALIDATION", `Month must be between 1 and ${duration}`, "monthNo");
  }
  // The auction for a month can be held a little before it starts, never further ahead.
  if (data.monthNo > currentMonthNo({ startDate, durationMonths: duration }, today) + 1) {
    throw new DomainError("VALIDATION", `Month ${data.monthNo} hasn't started yet`, "monthNo");
  }
  if (others.some((a) => a.monthNo === data.monthNo)) {
    throw new DomainError("DUPLICATE", `Month ${data.monthNo} auction is already recorded for ${groupName}`, "monthNo");
  }
  if (data.auctionDate > today) {
    throw new DomainError("VALIDATION", "Auction date can't be in the future", "auctionDate");
  }

  if (!winnerRow) throw new DomainError("NOT_FOUND", "Winner not found", "winnerMembershipId");
  const winner = toMembership(winnerRow);
  if (winner.groupId !== data.groupId) {
    throw new DomainError("VALIDATION", "The winner must be a member of this group", "winnerMembershipId");
  }
  const earlierWin = others.find((a) => a.winnerMembershipId === winner.id);
  if (earlierWin || (winner.hasWonAuction && winner.id !== self?.winnerMembershipId)) {
    throw new DomainError(
      "CONFLICT",
      `Ticket #${winner.ticketNo} has already won ${earlierWin ? `Month ${earlierWin.monthNo}` : "an auction"} in this group`,
      "winnerMembershipId",
    );
  }

  if (data.bidDiscount >= chitValue) {
    throw new DomainError("VALIDATION", `Discount must be less than the ${rupees(chitValue)} chit value`, "bidDiscount");
  }
  if (data.prizeAmountPaid > chitValue - data.bidDiscount) {
    throw new DomainError(
      "VALIDATION",
      `Prize can't be more than ${rupees(chitValue - data.bidDiscount)} (chit value − discount)`,
      "prizeAmountPaid",
    );
  }
  // Fixed when the result is saved, so a later change to the commission % or the
  // member count never rewrites what members were already told they owe.
  const terms = (await getGroup(data.groupId))!;
  const split = splitDiscount({
    chitValue,
    commissionPercent: terms.commissionPercent,
    bidDiscount: data.bidDiscount,
    memberCount: members.length,
    monthlyInstallment: terms.monthlyInstallment,
  });
  return { groupName, winner, split };
}

/** Rebuild the group's per-month dividends from its saved auctions. */
async function syncDividends(groupId: string) {
  const db = await getDriver();
  const rows = await db.select(T.auctions, {
    filter: { field: AuctionF.groupId, eq: groupId },
    fields: [AuctionF.monthNo, AuctionF.dividend],
  });
  const dividends: Record<number, number> = {};
  for (const { fields: f } of rows) {
    const amount = num(f[AuctionF.dividend]);
    if (amount > 0) dividends[num(f[AuctionF.monthNo])] = amount;
  }
  await writeGroupDividends(groupId, dividends);
}

function toFields(data: AuctionData, groupName: string, split: { commission: number; dividend: number }) {
  return {
    [AuctionF.commission]: split.commission,
    [AuctionF.dividend]: split.dividend,
    [AuctionF.label]: `${groupName} · Month ${data.monthNo}`,
    [AuctionF.monthNo]: data.monthNo,
    [AuctionF.winner]: linkTo(data.winnerMembershipId),
    [AuctionF.winnerMembershipId]: data.winnerMembershipId,
    [AuctionF.bidDiscount]: data.bidDiscount,
    [AuctionF.prizeAmountPaid]: data.prizeAmountPaid,
    [AuctionF.auctionDate]: data.auctionDate,
    // `null` clears the notes when they are removed on edit.
    [AuctionF.notes]: data.notes ?? null,
  };
}

/** Save the result the owner enters after each monthly auction and mark the winner. */
export async function createAuction(input: AuctionInput): Promise<Auction> {
  const data = parseInput(auctionInputSchema, input);
  const { groupName, winner, split } = await checkAuction(data);
  const db = await getDriver();
  const [created] = await db.create(T.auctions, [
    {
      ...toFields(data, groupName, split),
      [AuctionF.group]: linkTo(data.groupId),
      [AuctionF.groupId]: data.groupId,
      [AuctionF.enteredBy]: linkTo(data.enteredById),
      [AuctionF.enteredById]: data.enteredById,
    },
  ]);
  await writeMembership(winner.id, { hasWonAuction: true });
  await syncDividends(data.groupId);
  invalidate(TAG);
  return toAuction(created!);
}

/** Owner correction of a saved result. Changing the winner moves the "has won" mark too. */
export async function updateAuction(id: string, patch: AuctionPatch): Promise<Auction> {
  const db = await getDriver();
  const row = await db.find(T.auctions, id);
  if (!row) throw new DomainError("NOT_FOUND", "Auction not found");
  const current = toAuction(row);
  const data = parseInput(auctionInputSchema, {
    groupId: current.groupId,
    monthNo: patch.monthNo ?? current.monthNo,
    winnerMembershipId: patch.winnerMembershipId ?? current.winnerMembershipId,
    bidDiscount: patch.bidDiscount ?? current.bidDiscount,
    prizeAmountPaid: patch.prizeAmountPaid ?? current.prizeAmountPaid,
    auctionDate: patch.auctionDate ?? current.auctionDate,
    notes: "notes" in patch ? patch.notes : current.notes,
  });
  const { groupName, split } = await checkAuction(data, current);
  const [updated] = await db.update(T.auctions, [{ id, fields: toFields(data, groupName, split) }]);
  if (data.winnerMembershipId !== current.winnerMembershipId) {
    if (current.winnerMembershipId) await writeMembership(current.winnerMembershipId, { hasWonAuction: false });
    await writeMembership(data.winnerMembershipId, { hasWonAuction: true });
  }
  await syncDividends(current.groupId);
  invalidate(TAG);
  return toAuction(updated!);
}

/** Owner correction: remove an auction entry and let that member win again. */
export async function deleteAuction(id: string): Promise<Auction> {
  const db = await getDriver();
  const row = await db.find(T.auctions, id);
  if (!row) throw new DomainError("NOT_FOUND", "Auction not found");
  const auction = toAuction(row);
  await db.destroy(T.auctions, [id]);
  if (auction.winnerMembershipId) await writeMembership(auction.winnerMembershipId, { hasWonAuction: false });
  await syncDividends(auction.groupId);
  invalidate(TAG);
  return auction;
}
