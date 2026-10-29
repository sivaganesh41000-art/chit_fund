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

const { createCustomerAction, deleteCustomerAction, joinGroupAction, removeMembershipAction, updateCustomerAction } =
  await import("@/app/(app)/customers/actions");
const { setDriver } = await import("@/lib/db/connection");
const { MemoryDriver } = await import("@/lib/db/memory-driver");
const { createCustomer, deleteCustomer, getCustomer, listCustomers } = await import("@/lib/db/customers");
const { createGroup } = await import("@/lib/db/groups");
const { addMember, listMemberships } = await import("@/lib/db/memberships");
const { recordPayment } = await import("@/lib/db/payments");
const { createUser, getUser } = await import("@/lib/db/users");
const { seedDatabase } = await import("@/lib/db/seed");
const { passwordFingerprint } = await import("@/lib/auth/session");
const { SESSION_COOKIE, signSessionToken } = await import("@/lib/auth/token");
const { getCustomerProfile } = await import("@/lib/services/customers");

const groupInput = (name: string) => ({
  name,
  chitValue: 100_000,
  memberLimit: 20,
  durationMonths: 20,
  monthlyInstallment: 5000,
  startDate: "2026-05-01",
  dueDay: 5,
  graceDays: 3,
});

let seq = 0;
async function signInAs(role: "Owner" | "Collector") {
  const user = await createUser({ name: role, email: `${role}${++seq}@t.in`, password: "password-123", role });
  const fresh = (await getUser(user.id))!;
  jar.set(SESSION_COOKIE, await signSessionToken({ sub: fresh.id, fp: passwordFingerprint(fresh.passwordHash), rm: false }));
}

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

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

beforeEach(() => {
  jar.clear();
  setDriver(new MemoryDriver());
});

describe("deleteCustomer", () => {
  it("only deletes people with no groups and no payments", async () => {
    const group = await createGroup(groupInput("Group A"));
    const inGroup = await createCustomer({ name: "Ravi", phone: "9876500001" });
    const loner = await createCustomer({ name: "Mistake", phone: "9876500002" });
    await addMember({ customerId: inGroup.id, groupId: group.id });
    await expect(deleteCustomer(inGroup.id)).rejects.toThrow("can't be deleted");
    await deleteCustomer(loner.id);
    expect(await getCustomer(loner.id)).toBeNull();
  });
});

describe("customer profile", () => {
  it("shows every group, combined dues and payment history on seeded data", async () => {
    const db = new MemoryDriver();
    setDriver(db);
    await seedDatabase(db, { today: "2026-10-29" });
    const memberships = await listMemberships();
    const counts = new Map<string, number>();
    for (const m of memberships) counts.set(m.customerId, (counts.get(m.customerId) ?? 0) + 1);
    const multiId = [...counts.entries()].find(([, n]) => n >= 2)![0];

    const profile = (await getCustomerProfile(multiId, "2026-10-29"))!;
    expect(profile.groups).toHaveLength(counts.get(multiId)!);
    expect(profile.totals.paid).toBe(profile.payments.reduce((s, p) => s + p.amount, 0));
    expect(profile.totals.paid).toBe(profile.groups.reduce((s, g) => s + g.paidTotal, 0));
    expect(profile.payments.map((p) => p.paidOn)).toEqual([...profile.payments.map((p) => p.paidOn)].sort().reverse());
    // Groups they're in are flagged in "Add to a group" with their ticket.
    for (const g of profile.groups) {
      expect(profile.joinable.find((j) => j.id === g.groupId)?.alreadyTicket).toBe(g.ticketNo);
    }
    expect(profile.groups.every((g) => !g.removable || (g.paidTotal === 0 && !g.hasWon))).toBe(true);
  });

  it("returns null for an unknown customer", async () => {
    expect(await getCustomerProfile("recNOPE")).toBeNull();
  });
});

describe("customer actions", () => {
  it("creates a customer and opens their profile", async () => {
    await signInAs("Owner");
    const target = await redirectTarget(
      createCustomerAction(null, form({ name: "Kavitha", phone: "+91 98400 11122", area: "Adyar", email: "", address: "", nominee: "" })),
    );
    const created = (await listCustomers()).find((c) => c.name === "Kavitha")!;
    expect(target).toBe(`/customers/${created.id}?new=1`);
    expect(created).toMatchObject({ phone: "9840011122", area: "Adyar" });
  });

  it("reports field errors instead of saving bad data", async () => {
    await signInAs("Owner");
    const c = await createCustomer({ name: "Priya", phone: "9840012345" });
    expect(await updateCustomerAction(c.id, null, form({ name: "Priya", phone: "123", email: "", area: "", address: "", nominee: "" }))).toMatchObject({
      ok: false,
      field: "phone",
    });
    expect(await updateCustomerAction(c.id, null, form({ name: "Priya S", phone: "9840012345", email: "bad", area: "", address: "", nominee: "" }))).toMatchObject({
      ok: false,
      field: "email",
    });
    expect(await updateCustomerAction(c.id, null, form({ name: "Priya S", phone: "9840012345", email: "", area: "T. Nagar", address: "", nominee: "" }))).toMatchObject({
      ok: true,
    });
    expect((await getCustomer(c.id))?.area).toBe("T. Nagar");
  });

  it("joins groups once each and removes only mistaken joins", async () => {
    await signInAs("Owner");
    const a = await createGroup(groupInput("Group A"));
    const b = await createGroup(groupInput("Group B"));
    const ravi = await createCustomer({ name: "Ravi Kumar", phone: "9876543210" });

    expect(await joinGroupAction(ravi.id, a.id)).toEqual({ ok: true, message: "Added as Ticket #1" });
    expect(await joinGroupAction(ravi.id, b.id)).toMatchObject({ ok: true });
    expect(await joinGroupAction(ravi.id, a.id)).toMatchObject({ ok: false, error: "Ravi Kumar is already in this group (Ticket #1)" });

    const memberships = await listMemberships();
    const ma = memberships.find((m) => m.groupId === a.id)!;
    const mb = memberships.find((m) => m.groupId === b.id)!;
    await recordPayment({ membershipId: ma.id, monthNo: 1, amount: 5000, paidOn: "2026-05-04", mode: "Cash" });
    expect(await removeMembershipAction(ma.id)).toMatchObject({ ok: false });
    expect(await removeMembershipAction(mb.id)).toEqual({ ok: true, message: "Removed from the group" });
    expect((await listMemberships()).map((m) => m.groupId)).toEqual([a.id]);
  });

  it("deletes only customers without history, then goes to search", async () => {
    await signInAs("Owner");
    const group = await createGroup(groupInput("Group A"));
    const kept = await createCustomer({ name: "Member", phone: "9876500011" });
    await addMember({ customerId: kept.id, groupId: group.id });
    expect(await deleteCustomerAction(kept.id)).toMatchObject({ ok: false });
    const loner = await createCustomer({ name: "Typo", phone: "9876500012" });
    expect(await redirectTarget(deleteCustomerAction(loner.id))).toBe("/search?deleted=1");
  });

  it("refuses collectors on every customer-changing action", async () => {
    const group = await createGroup(groupInput("Group A"));
    const c = await createCustomer({ name: "Ravi", phone: "9876543210" });
    const m = await addMember({ customerId: c.id, groupId: group.id });
    await signInAs("Collector");
    const denied = { ok: false, error: "You don't have permission to do that" };
    expect(await createCustomerAction(null, form({ name: "X", phone: "9123456789" }))).toEqual(denied);
    expect(await updateCustomerAction(c.id, null, form({ name: "Hacked", phone: "9876543210" }))).toEqual(denied);
    expect(await deleteCustomerAction(c.id)).toEqual(denied);
    expect(await joinGroupAction(c.id, group.id)).toEqual(denied);
    expect(await removeMembershipAction(m.id)).toEqual(denied);
    expect((await getCustomer(c.id))?.name).toBe("Ravi");
  });
});
