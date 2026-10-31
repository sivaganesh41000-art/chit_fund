import { beforeEach, describe, expect, it } from "vitest";
import { createAuction, deleteAuction } from "@/lib/db/auctions";
import { setDriver } from "@/lib/db/connection";
import { createCustomer, updateCustomer } from "@/lib/db/customers";
import { createGroup, updateGroup } from "@/lib/db/groups";
import { addMember, getMembership, listGroupMembers, removeMember } from "@/lib/db/memberships";
import { MemoryDriver } from "@/lib/db/memory-driver";
import { deletePayment, listPayments, recalculatePaidTotals, recordPayment } from "@/lib/db/payments";
import { MembershipF, T } from "@/lib/db/schema";
import { createUser, findUserByEmail, updateUser, verifyPassword } from "@/lib/db/users";
import type { GroupInput } from "@/lib/validation";

let db: MemoryDriver;
beforeEach(() => {
  db = new MemoryDriver();
  setDriver(db);
});

const groupInput = (overrides: Partial<GroupInput> = {}): GroupInput => ({
  name: "Group A",
  chitValue: 100_000,
  memberLimit: 20,
  durationMonths: 20,
  monthlyInstallment: 5000,
  startDate: "2026-05-01",
  dueDay: 5,
  graceDays: 3,
  ...overrides,
});

let phoneSeq = 0;
const newCustomer = (name = "Ravi Kumar") =>
  createCustomer({ name, phone: `98765${String(++phoneSeq).padStart(5, "0")}` });

describe("groups", () => {
  it("only allows 10–50 members", async () => {
    await expect(createGroup(groupInput({ memberLimit: 9 }))).rejects.toThrow("at least 10 members");
    await expect(createGroup(groupInput({ memberLimit: 51 }))).rejects.toThrow("at most 50 members");
    await expect(createGroup(groupInput({ memberLimit: 50 }))).resolves.toMatchObject({ memberLimit: 50 });
  });

  it("allows a chit value up to ₹1 crore", async () => {
    await expect(createGroup(groupInput({ name: "Big", chitValue: 1_00_00_000 }))).resolves.toMatchObject({ chitValue: 1_00_00_000 });
    await expect(createGroup(groupInput({ name: "Too big", chitValue: 1_00_00_001 }))).rejects.toThrow("at most ₹1 crore");
  });

  it("rejects duplicate names regardless of case", async () => {
    await createGroup(groupInput());
    await expect(createGroup(groupInput({ name: " group a " }))).rejects.toMatchObject({ code: "DUPLICATE" });
  });

  it("will not shrink the limit below the current member count", async () => {
    const group = await createGroup(groupInput({ memberLimit: 30 }));
    for (let i = 0; i < 25; i++) await addMember({ customerId: (await newCustomer()).id, groupId: group.id });
    await expect(updateGroup(group.id, { memberLimit: 24 })).rejects.toThrow("already has 25 members");
    await expect(updateGroup(group.id, { memberLimit: 25 })).resolves.toMatchObject({ memberLimit: 25 });
    await expect(updateGroup(group.id, { memberLimit: 50 })).resolves.toMatchObject({ memberLimit: 50 });
  });
});

describe("customers", () => {
  it("normalises phone numbers and blocks duplicates", async () => {
    const c = await createCustomer({ name: "Priya", phone: "+91 98400-12345" });
    expect(c.phone).toBe("9840012345");
    await expect(createCustomer({ name: "Someone else", phone: "09840012345" })).rejects.toThrow("already belongs to Priya");
    await expect(createCustomer({ name: "Bad", phone: "12345" })).rejects.toThrow("10-digit");
  });

  it("can clear optional fields", async () => {
    const c = await createCustomer({ name: "Priya", phone: "9840012345", area: "Adyar" });
    expect((await updateCustomer(c.id, { area: "" })).area).toBeUndefined();
  });
});

describe("memberships", () => {
  it("never adds the same customer to the same group twice, but allows other groups", async () => {
    const a = await createGroup(groupInput({ name: "Group A" }));
    const b = await createGroup(groupInput({ name: "Group B" }));
    const ravi = await newCustomer("Ravi Kumar");
    await addMember({ customerId: ravi.id, groupId: a.id });
    await expect(addMember({ customerId: ravi.id, groupId: a.id })).rejects.toThrow(
      "Ravi Kumar is already in this group (Ticket #1)",
    );
    await expect(addMember({ customerId: ravi.id, groupId: b.id })).resolves.toMatchObject({ groupId: b.id });
  });

  it("blocks joining a full group and assigns the lowest free ticket", async () => {
    const group = await createGroup(groupInput());
    const first = await addMember({ customerId: (await newCustomer()).id, groupId: group.id, ticketNo: 2 });
    expect(first.ticketNo).toBe(2);
    expect((await addMember({ customerId: (await newCustomer()).id, groupId: group.id })).ticketNo).toBe(1);
    await expect(addMember({ customerId: (await newCustomer()).id, groupId: group.id, ticketNo: 2 })).rejects.toThrow(
      "Ticket #2 is already taken",
    );
    while ((await listGroupMembers(group.id)).length < 20) {
      await addMember({ customerId: (await newCustomer()).id, groupId: group.id });
    }
    await expect(addMember({ customerId: (await newCustomer()).id, groupId: group.id })).rejects.toMatchObject({
      code: "GROUP_FULL",
    });
  });

  it("does not accept members into a completed group", async () => {
    const group = await createGroup(groupInput({ status: "Completed" }));
    await expect(addMember({ customerId: (await newCustomer()).id, groupId: group.id })).rejects.toMatchObject({
      code: "GROUP_CLOSED",
    });
  });
});

describe("payments", () => {
  it("keeps the member's running total in step with payments", async () => {
    const group = await createGroup(groupInput());
    const m = await addMember({ customerId: (await newCustomer()).id, groupId: group.id });
    const p1 = await recordPayment({ membershipId: m.id, monthNo: 1, amount: 5000, paidOn: "2026-05-04", mode: "Cash" });
    await recordPayment({ membershipId: m.id, monthNo: 2, amount: 2500, paidOn: "2026-06-05", mode: "UPI", reference: "UPI1" });
    expect((await getMembership(m.id))!.paidTotal).toBe(7500);
    expect(p1.receiptNo).toMatch(/^R260504-[A-Z0-9]{4}$/);
    expect(await listPayments({ membershipId: m.id })).toHaveLength(2);

    await deletePayment(p1.id);
    expect((await getMembership(m.id))!.paidTotal).toBe(2500);

    await expect(
      recordPayment({ membershipId: m.id, monthNo: 21, amount: 5000, paidOn: "2026-06-05", mode: "Cash" }),
    ).rejects.toThrow("between 1 and 20");
    await expect(removeMember(m.id)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("recalculates totals after manual database edits", async () => {
    const group = await createGroup(groupInput());
    const m = await addMember({ customerId: (await newCustomer()).id, groupId: group.id });
    await recordPayment({ membershipId: m.id, monthNo: 1, amount: 5000, paidOn: "2026-05-04", mode: "Cash" });
    await db.update(T.memberships, [{ id: m.id, fields: { [MembershipF.paidTotal]: 99 } }]);
    expect(await recalculatePaidTotals()).toBe(1);
    expect((await getMembership(m.id))!.paidTotal).toBe(5000);
  });
});

describe("auctions", () => {
  it("allows one auction per month and one win per member", async () => {
    const group = await createGroup(groupInput());
    const winner = await addMember({ customerId: (await newCustomer()).id, groupId: group.id });
    const other = await addMember({ customerId: (await newCustomer()).id, groupId: group.id });
    const base = { groupId: group.id, bidDiscount: 20_000, prizeAmountPaid: 80_000, auctionDate: "2026-05-08" };

    const auction = await createAuction({ ...base, monthNo: 1, winnerMembershipId: winner.id });
    expect((await getMembership(winner.id))!.hasWonAuction).toBe(true);
    await expect(createAuction({ ...base, monthNo: 1, winnerMembershipId: other.id })).rejects.toThrow(
      "Month 1 auction is already recorded",
    );
    await expect(createAuction({ ...base, monthNo: 2, winnerMembershipId: winner.id })).rejects.toThrow(
      "has already won",
    );
    await expect(
      createAuction({ ...base, monthNo: 2, winnerMembershipId: other.id, prizeAmountPaid: 150_000 }),
    ).rejects.toThrow("Prize can't be more than ₹80,000");

    await deleteAuction(auction.id);
    expect((await getMembership(winner.id))!.hasWonAuction).toBe(false);
  });

  it("rejects a winner from another group", async () => {
    const a = await createGroup(groupInput({ name: "Group A" }));
    const b = await createGroup(groupInput({ name: "Group B" }));
    const outsider = await addMember({ customerId: (await newCustomer()).id, groupId: b.id });
    await expect(
      createAuction({
        groupId: a.id,
        monthNo: 1,
        winnerMembershipId: outsider.id,
        bidDiscount: 0,
        prizeAmountPaid: 1000,
        auctionDate: "2026-05-08",
      }),
    ).rejects.toThrow("must be a member of this group");
  });
});

describe("users", () => {
  it("hashes passwords, rejects duplicate emails and keeps one owner", async () => {
    const owner = await createUser({ name: "Sridhar", email: "Owner@Test.in", password: "secret-123", role: "Owner" });
    expect(owner.email).toBe("owner@test.in");
    expect(owner.passwordHash).not.toContain("secret");
    expect(await verifyPassword((await findUserByEmail("OWNER@test.in"))!, "secret-123")).toBe(true);
    await expect(
      createUser({ name: "Dup", email: "owner@test.in", password: "secret-123", role: "Collector" }),
    ).rejects.toMatchObject({ code: "DUPLICATE" });
    await expect(updateUser(owner.id, { role: "Collector" })).rejects.toThrow("at least one active owner");
  });
});
