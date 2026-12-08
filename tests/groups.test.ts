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

const { addMembersAction, checkGroupNameAction, createGroupAction, deleteGroupAction, quickCreateCustomerAction, updateGroupAction } =
  await import("@/app/(app)/groups/actions");
const { setDriver } = await import("@/lib/db/connection");
const { MemoryDriver } = await import("@/lib/db/memory-driver");
const { createCustomer, listCustomers } = await import("@/lib/db/customers");
const { createAuction, listAuctions } = await import("@/lib/db/auctions");
const { createGroup, getGroup, updateGroup } = await import("@/lib/db/groups");
const { addMembers, listGroupMembers } = await import("@/lib/db/memberships");
const { listPayments, recordPayment } = await import("@/lib/db/payments");
const { createUser, getUser } = await import("@/lib/db/users");
const { seedDatabase } = await import("@/lib/db/seed");
const { passwordFingerprint } = await import("@/lib/auth/session");
const { SESSION_COOKIE, signSessionToken } = await import("@/lib/auth/token");
const { monthCellStatus, memberDues } = await import("@/lib/dues");
const { getCustomerOptions, getGroupDetail, getGroupList } = await import("@/lib/services/groups");

const groupInput = (name = "Group A") => ({
  name,
  chitValue: 100_000,
  memberLimit: 20,
  durationMonths: 20,
  monthlyInstallment: 5000,
  startDate: "2026-05-01",
  dueDay: 5,
  graceDays: 3,
});

let phoneSeq = 0;
async function customers(n: number) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(await createCustomer({ name: `Person ${i}`, phone: `90000${String(++phoneSeq).padStart(5, "0")}` }));
  return out;
}

async function signInAs(role: "Owner" | "Collector") {
  const user = await createUser({ name: role, email: `${role.toLowerCase()}${phoneSeq++}@t.in`, password: "password-123", role });
  const fresh = (await getUser(user.id))!;
  jar.set(SESSION_COOKIE, await signSessionToken({ sub: fresh.id, fp: passwordFingerprint(fresh.passwordHash), rm: false }));
}

beforeEach(() => {
  jar.clear();
  setDriver(new MemoryDriver());
});

describe("monthCellStatus", () => {
  const group = { startDate: "2026-05-01", dueDay: 5, graceDays: 3, durationMonths: 20, monthlyInstallment: 5000 };
  it("colours each month from the running total, oldest first", () => {
    const today = "2026-10-29";
    // ₹22,500 = months 1–4 paid, month 5 half paid, month 6 unpaid and past grace
    const cells = [1, 2, 3, 4, 5, 6, 7].map((n) => monthCellStatus(group, 22_500, n, today));
    expect(cells).toEqual(["paid", "paid", "paid", "paid", "partial", "overdue", "upcoming"]);
    expect(monthCellStatus(group, 25_000, 6, "2026-10-07")).toBe("due"); // inside grace
  });
});

describe("addMembers", () => {
  it("adds a batch with sequential tickets after existing members", async () => {
    const group = await createGroup(groupInput());
    const people = await customers(5);
    await addMembers(group.id, [people[0]!.id]);
    const added = await addMembers(group.id, people.slice(1).map((p) => p.id));
    expect(added.map((m) => m.ticketNo)).toEqual([2, 3, 4, 5]);
  });

  it("rejects the whole batch if anyone is already in the group or it would overflow", async () => {
    const group = await createGroup(groupInput());
    const people = await customers(22);
    await addMembers(group.id, [people[0]!.id]);
    await expect(addMembers(group.id, [people[1]!.id, people[0]!.id])).rejects.toThrow("Already in this group: Person 0 (Ticket #1)");
    await expect(addMembers(group.id, people.slice(1).map((p) => p.id))).rejects.toThrow("only 19 places left, but 21 were picked");
    await expect(addMembers(group.id, [people[1]!.id, people[1]!.id])).rejects.toThrow("picked twice");
    expect(await listGroupMembers(group.id)).toHaveLength(1);
  });
});

describe("updateGroup money terms", () => {
  it("can change terms before any payment, but not after", async () => {
    const group = await createGroup(groupInput());
    const [p] = await customers(1);
    const [m] = await addMembers(group.id, [p!.id]);
    await expect(updateGroup(group.id, { monthlyInstallment: 5200 })).resolves.toMatchObject({ monthlyInstallment: 5200 });
    await recordPayment({ membershipId: m!.id, monthNo: 1, amount: 5200, paidOn: "2026-05-04", mode: "Cash" });
    await expect(updateGroup(group.id, { chitValue: 120_000 })).rejects.toThrow("can't change after payments");
    await expect(updateGroup(group.id, { graceDays: 5, name: "Group A2" })).resolves.toMatchObject({ graceDays: 5 });
  });
});

describe("group services on seeded data", () => {
  it("builds consistent list and detail views", async () => {
    const db = new MemoryDriver();
    setDriver(db);
    await seedDatabase(db, { today: "2026-10-29" });
    const list = await getGroupList("2026-10-29");
    expect(list).toHaveLength(5);

    const groupA = list.find((g) => g.name.includes("Group A"))!;
    const detail = (await getGroupDetail(groupA.id, "2026-10-29"))!;
    expect(detail.members).toHaveLength(groupA.memberCount);
    expect(detail.months).toHaveLength(detail.group.durationMonths);
    expect(detail.members.every((m) => m.cells.length === detail.group.durationMonths)).toBe(true);
    expect(detail.members.map((m) => m.ticketNo)).toEqual([...detail.members.map((m) => m.ticketNo)].sort((a, b) => a - b));
    expect(detail.termsLocked).toBe(true);
    expect(detail.auctions.length).toBe(detail.members.filter((m) => m.hasWon).length);
    // Overdue in the summary matches the per-member dues.
    const overdue = detail.members.reduce((s, m) => s + memberDues(detail.group, m.paidTotal, "2026-10-29").overdueAmount, 0);
    expect(detail.summary.overdueAmount).toBe(overdue);

    const options = await getCustomerOptions();
    expect(options.some((o) => o.groups.length >= 2)).toBe(true);
  });
});

describe("group actions", () => {
  it("lets the owner create a group with members in one go", async () => {
    await signInAs("Owner");
    const people = await customers(3);
    const result = await createGroupAction({ group: groupInput("Murugan 2L"), memberIds: people.map((p) => p.id) });
    expect(result).toMatchObject({ ok: true, added: 3 });
    if (!result.ok) throw new Error();
    expect((await getGroup(result.groupId))?.name).toBe("Murugan 2L");
    expect((await listGroupMembers(result.groupId)).map((m) => m.ticketNo)).toEqual([1, 2, 3]);
    expect(await checkGroupNameAction(" murugan 2l ")).toMatchObject({ ok: false, field: "name" });
  });

  it("enforces 10–50 members and unique names on create", async () => {
    await signInAs("Owner");
    expect(await createGroupAction({ group: { ...groupInput(), memberLimit: 9 }, memberIds: [] })).toMatchObject({
      ok: false,
      field: "memberLimit",
    });
    await createGroupAction({ group: groupInput("Same"), memberIds: [] });
    expect(await createGroupAction({ group: groupInput("SAME"), memberIds: [] })).toMatchObject({ ok: false, field: "name" });
  });

  it("refuses collectors on every group-changing action", async () => {
    const group = await createGroup(groupInput());
    const [p] = await customers(1);
    await signInAs("Collector");
    const denied = { ok: false, error: "You don't have permission to do that" };
    expect(await createGroupAction({ group: groupInput("X Group"), memberIds: [] })).toEqual(denied);
    expect(await addMembersAction(group.id, [p!.id])).toEqual(denied);
    expect(await updateGroupAction(group.id, { name: "Hacked" })).toEqual(denied);
    expect(await quickCreateCustomerAction({ name: "New", phone: "9123456789" })).toEqual(denied);
    expect((await getGroup(group.id))?.name).toBe("Group A");
  });

  it("quick-creates customers and reports duplicate phones", async () => {
    await signInAs("Owner");
    const first = await quickCreateCustomerAction({ name: "Ravi", phone: "98765 43210", area: "Adyar" });
    expect(first).toMatchObject({ ok: true, customer: { name: "Ravi", phone: "9876543210", groups: [] } });
    expect(await quickCreateCustomerAction({ name: "Other", phone: "+919876543210" })).toMatchObject({ ok: false, field: "phone" });
  });
});

/** redirect() works by throwing; return where it was going. */
async function redirectTarget(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    const digest = (error as { digest?: string }).digest ?? "";
    if (digest.startsWith("NEXT_REDIRECT")) return digest.split(";")[2];
    throw error;
  }
  return null;
}

describe("deleting a group", () => {
  it("needs the owner and the exact name, then removes the group with its members, payments and auctions", async () => {
    const doomed = await createGroup(groupInput("Lakshmi 1L"));
    const kept = await createGroup(groupInput("Kept"));
    const people = await customers(2);
    const [a, b] = await addMembers(doomed.id, people.map((p) => p.id), "2026-05-01");
    const [k] = await addMembers(kept.id, [people[0]!.id], "2026-05-01");
    await recordPayment({ membershipId: a!.id, monthNo: 1, amount: 5000, paidOn: "2026-05-04", mode: "Cash" });
    await recordPayment({ membershipId: k!.id, monthNo: 1, amount: 5000, paidOn: "2026-05-04", mode: "UPI" });
    await createAuction({ groupId: doomed.id, monthNo: 1, winnerMembershipId: b!.id, bidDiscount: 20_000, prizeAmountPaid: 80_000, auctionDate: "2026-05-10" });

    await signInAs("Collector");
    expect(await deleteGroupAction(doomed.id, "Lakshmi 1L")).toEqual({ ok: false, error: "You don't have permission to do that" });

    await signInAs("Owner");
    expect(await deleteGroupAction(doomed.id, "Lakshmi")).toMatchObject({ ok: false, field: "confirmName" });
    expect(await getGroup(doomed.id)).toBeTruthy();

    expect(await redirectTarget(deleteGroupAction(doomed.id, " lakshmi 1l "))).toBe("/groups?deleted=1");
    expect(await getGroup(doomed.id)).toBeFalsy();
    expect(await listGroupMembers(doomed.id)).toEqual([]);
    expect(await listPayments({ groupId: doomed.id })).toEqual([]);
    expect((await listAuctions()).filter((x) => x.groupId === doomed.id)).toEqual([]);

    // Other groups and the customers themselves are untouched.
    expect(await listGroupMembers(kept.id)).toHaveLength(1);
    expect(await listPayments({ groupId: kept.id })).toHaveLength(1);
    expect(await listCustomers()).toHaveLength(2);
  });
});
