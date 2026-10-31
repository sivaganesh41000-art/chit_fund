import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { createAuctionAction, deleteAuctionAction, updateAuctionAction } = await import("@/app/(app)/groups/actions");
const { setDriver } = await import("@/lib/db/connection");
const { MemoryDriver } = await import("@/lib/db/memory-driver");
const { createAuction, deleteAuction, updateAuction } = await import("@/lib/db/auctions");
const { createCustomer } = await import("@/lib/db/customers");
const { createGroup, updateGroup } = await import("@/lib/db/groups");
const { addMember, getMembership } = await import("@/lib/db/memberships");
const { createUser, getUser } = await import("@/lib/db/users");
const { passwordFingerprint } = await import("@/lib/auth/session");
const { SESSION_COOKIE, signSessionToken } = await import("@/lib/auth/token");
const { addDays, todayISO } = await import("@/lib/dates");
const { auctionResultText, canEnterAuction, eligibleWinners, nextAuctionMonth, openMonths, toAuctionGroup } = await import("@/lib/auction");
const { getGroupDetail } = await import("@/lib/services/groups");
const { getAuctionOverview } = await import("@/lib/services/auctions");

// A 20-month ₹1,00,000 group that started 5 months ago, so today is month 6.
const today = todayISO();
const [y, m] = today.split("-").map(Number);
const start = new Date(Date.UTC(y!, m! - 1 - 5, 1)).toISOString().slice(0, 10);

let phoneSeq = 0;
async function setup(name = "Group A", members = 3) {
  const group = await createGroup({ name, chitValue: 100_000, memberLimit: 20, durationMonths: 20, monthlyInstallment: 5000, startDate: start, dueDay: 1, graceDays: 3 });
  const tickets = [];
  for (let i = 0; i < members; i++) {
    const c = await createCustomer({ name: `Member ${++phoneSeq}`, phone: `98765${String(phoneSeq).padStart(5, "0")}` });
    tickets.push(await addMember({ customerId: c.id, groupId: group.id }));
  }
  return { group, tickets };
}

const result = (groupId: string, monthNo: number, winnerMembershipId: string) => ({
  groupId,
  monthNo,
  winnerMembershipId,
  bidDiscount: 20_000,
  prizeAmountPaid: 80_000,
  auctionDate: today,
});

async function signInAs(role: "Owner" | "Collector", name: string) {
  const user = await createUser({ name, email: `${name.toLowerCase()}@t.in`, password: "password-123", role });
  const fresh = (await getUser(user.id))!;
  jar.set(SESSION_COOKIE, await signSessionToken({ sub: fresh.id, fp: passwordFingerprint(fresh.passwordHash), rm: false }));
  return user;
}

beforeEach(() => {
  jar.clear();
  setDriver(new MemoryDriver());
});

describe("auction sheet helpers", () => {
  it("suggests the next month without a result and only members who haven't won", async () => {
    const { group, tickets } = await setup();
    let g = toAuctionGroup((await getGroupDetail(group.id, today))!);
    expect(nextAuctionMonth(g, today)).toBe(1);
    // Months that have started, plus next month (auctions are sometimes held early).
    expect(openMonths(g, today).map((o) => o.no)).toEqual([1, 2, 3, 4, 5, 6, 7]);

    // Month 1 skipped (foreman's month): month 3 is entered, so month 4 is suggested next.
    await createAuction(result(group.id, 3, tickets[0]!.id));
    g = toAuctionGroup((await getGroupDetail(group.id, today))!);
    expect(nextAuctionMonth(g, today)).toBe(4);
    expect(openMonths(g, today).map((o) => o.no)).not.toContain(3);
    expect(eligibleWinners(g).map((w) => w.membershipId)).toEqual([tickets[1]!.id, tickets[2]!.id]);
    // Editing keeps the auction's own month and winner available.
    expect(openMonths(g, today, { monthNo: 3 }).map((o) => o.no)).toContain(3);
    expect(eligibleWinners(g, { winnerMembershipId: tickets[0]!.id })).toHaveLength(3);

    await createAuction(result(group.id, 4, tickets[1]!.id));
    await createAuction(result(group.id, 5, tickets[2]!.id));
    g = toAuctionGroup((await getGroupDetail(group.id, today))!);
    expect(canEnterAuction(g, today)).toBe(false); // everyone has won
  });

  it("writes a WhatsApp announcement", () => {
    const text = auctionResultText({
      groupName: "Group B",
      monthLabel: "Month 6 · Oct 2026",
      winnerName: "Kavitha Chandran",
      ticketNo: 12,
      bidDiscount: 20_000,
      prizeAmountPaid: 80_000,
      auctionDate: "2026-10-29",
    });
    expect(text).toContain("Group B · Month 6 · Oct 2026");
    expect(text).toContain("Winner: *Kavitha Chandran* (Ticket #12)");
    expect(text).toContain("Prize amount: *₹80,000*");
    expect(text).toContain("Auction date: 29-10-2026");
  });
});

describe("auction rules", () => {
  it("rejects future dates, months that haven't started and impossible amounts", async () => {
    const { group, tickets } = await setup();
    const base = result(group.id, 6, tickets[0]!.id);
    await expect(createAuction({ ...base, auctionDate: addDays(today, 1) })).rejects.toThrow("can't be in the future");
    await expect(createAuction({ ...base, monthNo: 8 })).rejects.toThrow("Month 8 hasn't started yet");
    await expect(createAuction({ ...base, bidDiscount: 100_000 })).rejects.toThrow("Discount must be less than the ₹1,00,000 chit value");
    await expect(createAuction({ ...base, prizeAmountPaid: 80_001 })).rejects.toThrow("Prize can't be more than ₹80,000");
    // Next month may be entered early; a smaller prize (dues deducted) is fine.
    await expect(createAuction({ ...base, monthNo: 7, prizeAmountPaid: 75_000, notes: "₹5,000 dues deducted" })).resolves.toMatchObject({
      monthNo: 7,
      notes: "₹5,000 dues deducted",
    });
  });

  it("moves the win to the new winner when the owner corrects it", async () => {
    const { group, tickets } = await setup();
    const [a, b, c] = tickets as [(typeof tickets)[0], (typeof tickets)[0], (typeof tickets)[0]];
    const auction = await createAuction({ ...result(group.id, 1, a.id), notes: "first" });
    await createAuction(result(group.id, 2, c.id));

    await expect(updateAuction(auction.id, { winnerMembershipId: c.id })).rejects.toThrow(`Ticket #${c.ticketNo} has already won Month 2`);
    await expect(updateAuction(auction.id, { monthNo: 2 })).rejects.toThrow("Month 2 auction is already recorded");

    const updated = await updateAuction(auction.id, { winnerMembershipId: b.id, bidDiscount: 25_000, prizeAmountPaid: 75_000, notes: "" });
    expect(updated).toMatchObject({ monthNo: 1, winnerMembershipId: b.id, bidDiscount: 25_000, notes: undefined });
    expect((await getMembership(a.id))!.hasWonAuction).toBe(false);
    expect((await getMembership(b.id))!.hasWonAuction).toBe(true);
    // Saving the same winner and month again is not a clash with itself.
    await expect(updateAuction(auction.id, { winnerMembershipId: b.id, monthNo: 1 })).resolves.toMatchObject({ monthNo: 1 });
  });
});

describe("dividends", () => {
  it("stores the commission and dividend, and lowers that month's installment for everyone", async () => {
    const { group, tickets } = await setup("Group D", 3);
    await updateGroup(group.id, { commissionPercent: 4 });
    // ₹20,000 − ₹4,000 (4% of ₹1,00,000) = ₹16,000 over 3 members → ₹5,333, capped at the ₹5,000 installment.
    const first = await createAuction(result(group.id, 1, tickets[0]!.id));
    expect(first).toMatchObject({ commission: 4000, dividend: 5000 });
    // ₹10,000 − ₹4,000 = ₹6,000 over 3 → ₹2,000 each.
    const second = await createAuction({ ...result(group.id, 2, tickets[1]!.id), bidDiscount: 10_000, prizeAmountPaid: 90_000 });
    expect(second).toMatchObject({ commission: 4000, dividend: 2000 });

    let detail = (await getGroupDetail(group.id))!;
    expect(detail.group.dividends).toEqual({ 1: 5000, 2: 2000 });
    expect(toAuctionGroup(detail).schedule.dividends).toEqual({ 1: 5000, 2: 2000 });

    // Editing the discount recalculates; deleting removes that month's dividend.
    await updateAuction(second.id, { bidDiscount: 7000, prizeAmountPaid: 93_000 });
    expect((await getGroupDetail(group.id))!.group.dividends).toEqual({ 1: 5000, 2: 1000 });
    await deleteAuction(first.id);
    detail = (await getGroupDetail(group.id))!;
    expect(detail.group.dividends).toEqual({ 2: 1000 });
  });

  it("defaults new groups to 5% and keeps commission within the legal limit", async () => {
    const { group } = await setup("Group E", 1);
    expect(group.commissionPercent).toBe(5);
    await expect(updateGroup(group.id, { commissionPercent: 6 })).rejects.toThrow("Commission can be at most 5%");
    await expect(updateGroup(group.id, { commissionPercent: 2.5 })).resolves.toMatchObject({ commissionPercent: 2.5 });
  });
});

describe("auction actions", () => {
  it("only the owner can enter, edit or delete; the owner is saved as entered by", async () => {
    const { group, tickets } = await setup();
    const input = result(group.id, 6, tickets[0]!.id);

    await signInAs("Collector", "Ramesh");
    expect(await createAuctionAction(input)).toEqual({ ok: false, error: "You don't have permission to do that" });

    await signInAs("Owner", "Sridhar");
    expect(await createAuctionAction({ ...input, notes: "Held at office" })).toEqual({ ok: true, message: "Month 6 result saved" });
    const [entry] = (await getGroupDetail(group.id, today))!.auctions;
    expect(entry).toMatchObject({ monthNo: 6, enteredBy: "Sridhar", notes: "Held at office", winnerCustomerId: expect.any(String) });
    expect(await createAuctionAction({ ...input, winnerMembershipId: tickets[1]!.id })).toMatchObject({ ok: false, field: "monthNo" });

    await signInAs("Collector", "Ravi");
    expect(await updateAuctionAction(entry!.id, { bidDiscount: 1 })).toMatchObject({ ok: false });
    expect(await deleteAuctionAction(entry!.id)).toMatchObject({ ok: false });

    await signInAs("Owner", "Selvi");
    expect(await updateAuctionAction(entry!.id, { bidDiscount: 30_000, prizeAmountPaid: 70_000 })).toEqual({ ok: true, message: "Month 6 result updated" });
    expect(await deleteAuctionAction(entry!.id)).toEqual({ ok: true, message: "Month 6 result deleted" });
    expect((await getMembership(tickets[0]!.id))!.hasWonAuction).toBe(false);
  });
});

describe("auction overview", () => {
  it("lists groups still missing this month's result first", async () => {
    const done = await setup("Group A", 2);
    await setup("Group B", 2);
    const finished = await setup("Group C", 1);
    await updateGroup(finished.group.id, { status: "Completed" });
    await createAuction(result(done.group.id, 6, done.tickets[0]!.id));

    const { groups, recent } = await getAuctionOverview(today);
    expect(groups.map((g) => [g.name, g.pending, g.nextMonth])).toEqual([
      ["Group B", true, 1],
      ["Group A", false, 7],
    ]);
    expect(recent).toMatchObject([{ groupName: "Group A", monthNo: 6, prizeAmountPaid: 80_000 }]);
  });
});
