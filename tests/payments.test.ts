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

const { deletePaymentAction, recordPaymentAction } = await import("@/app/(app)/payments/actions");
const { setDriver } = await import("@/lib/db/connection");
const { MemoryDriver } = await import("@/lib/db/memory-driver");
const { createCustomer } = await import("@/lib/db/customers");
const { createGroup } = await import("@/lib/db/groups");
const { addMember, getMembership } = await import("@/lib/db/memberships");
const { recordPayment } = await import("@/lib/db/payments");
const { createUser, getUser } = await import("@/lib/db/users");
const { passwordFingerprint } = await import("@/lib/auth/session");
const { SESSION_COOKIE, signSessionToken } = await import("@/lib/auth/token");
const { addDays, todayISO } = await import("@/lib/dates");
const { monthOptions, paymentDefaults } = await import("@/lib/collect");
const { receiptText } = await import("@/lib/receipt");
const { getPaymentsOverview, getReceipt } = await import("@/lib/services/payments");

// A 20-month ₹5,000 group that started 5 months ago, so months 1–5 or 6 are due today.
const today = todayISO();
const [y, m] = today.split("-").map(Number);
const start = new Date(Date.UTC(y!, m! - 1 - 5, 1)).toISOString().slice(0, 10);
const schedule = { startDate: start, dueDay: 1, graceDays: 3, durationMonths: 20, monthlyInstallment: 5000 };

async function setup() {
  const group = await createGroup({ name: "Group A", chitValue: 100_000, memberLimit: 20, durationMonths: 20, monthlyInstallment: 5000, startDate: start, dueDay: 1, graceDays: 3 });
  const ravi = await createCustomer({ name: "Ravi Kumar", phone: "9876543210" });
  const member = await addMember({ customerId: ravi.id, groupId: group.id });
  return { group, ravi, member };
}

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

describe("paymentDefaults", () => {
  const target = (paidTotal: number) => ({
    membershipId: "m",
    customerName: "Ravi",
    customerPhone: "9876543210",
    groupName: "A",
    ticketNo: 1,
    paidTotal,
    schedule,
  });

  it("suggests the oldest unpaid month and what clears it", () => {
    expect(paymentDefaults(target(0), today)).toMatchObject({ month: 1, monthRemainder: 5000, remainingTotal: 100_000 });
    expect(paymentDefaults(target(12_500), today)).toMatchObject({ month: 3, monthRemainder: 2500 });
    expect(paymentDefaults(target(100_000), today)).toMatchObject({ month: null, monthRemainder: 0, remainingTotal: 0 });
  });

  it("labels every month of the chit", () => {
    const options = monthOptions(schedule);
    expect(options).toHaveLength(20);
    expect(options[0]!.label).toMatch(/^Month 1 · [A-Z][a-z]{2} \d{4}$/);
  });
});

describe("recordPayment rules", () => {
  it("rejects future dates and amounts above what's left for the whole chit", async () => {
    const { member } = await setup();
    const base = { membershipId: member.id, monthNo: 1, mode: "Cash" as const };
    await expect(recordPayment({ ...base, amount: 5000, paidOn: addDays(today, 1) })).rejects.toThrow("can't be in the future");
    await expect(recordPayment({ ...base, amount: 100_001, paidOn: today })).rejects.toThrow("more than the ₹1,00,000 left");
    await recordPayment({ ...base, amount: 100_000, paidOn: today });
    await expect(recordPayment({ ...base, amount: 1, paidOn: today })).rejects.toThrow("already paid the full chit");
  });
});

describe("receipts", () => {
  it("shows balance, ticket and who received it, and reads well as text", async () => {
    const { member } = await setup();
    const sridhar = await createUser({ name: "Sridhar", email: "s@t.in", password: "password-123", role: "Owner" });
    const payment = await recordPayment({ membershipId: member.id, monthNo: 1, amount: 5000, paidOn: today, mode: "UPI", reference: "UPI123", recordedById: sridhar.id });
    const receipt = (await getReceipt(payment.id, today))!;
    expect(receipt).toMatchObject({ customerName: "Ravi Kumar", ticketNo: 1, amount: 5000, recordedBy: "Sridhar", mode: "UPI" });
    expect(receipt.balanceDue).toBeGreaterThan(0);

    const text = receiptText(receipt);
    expect(text).toContain("Amount received: *₹5,000* (UPI, ref UPI123)");
    expect(text).toContain("Ravi Kumar (98765 43210)");
    expect(text).toContain("Received by: Sridhar");
    expect(await getReceipt("recNOPE")).toBeNull();
  });
});

describe("payments overview", () => {
  it("totals today's collection by mode, newest first", async () => {
    const { member } = await setup();
    await recordPayment({ membershipId: member.id, monthNo: 1, amount: 5000, paidOn: today, mode: "Cash" });
    // "Newest" is by save time; make sure the two saves don't share a millisecond.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await recordPayment({ membershipId: member.id, monthNo: 2, amount: 3000, paidOn: today, mode: "UPI" });
    const overview = await getPaymentsOverview(today);
    expect(overview.today).toMatchObject({ total: 8000, count: 2, byMode: { Cash: 5000, UPI: 3000, Bank: 0 } });
    expect(overview.recent.map((p) => p.amount)).toEqual([3000, 5000]);
  });
});

describe("payment actions", () => {
  it("lets collectors record payments and saves who recorded them", async () => {
    const { member } = await setup();
    await signInAs("Collector", "Ramesh");
    const result = await recordPaymentAction({ membershipId: member.id, monthNo: 1, amount: 5000, paidOn: today, mode: "Cash" });
    expect(result).toMatchObject({ ok: true, receipt: { amount: 5000, recordedBy: "Ramesh" } });
    expect((await getMembership(member.id))!.paidTotal).toBe(5000);
  });

  it("returns field errors for bad input", async () => {
    const { member } = await setup();
    await signInAs("Owner", "Sridhar");
    expect(await recordPaymentAction({ membershipId: member.id, monthNo: 1, amount: 0, paidOn: today, mode: "Cash" })).toMatchObject({
      ok: false,
      field: "amount",
    });
  });

  it("only owners can delete a payment, which takes it back off the total", async () => {
    const { member } = await setup();
    const payment = await recordPayment({ membershipId: member.id, monthNo: 1, amount: 5000, paidOn: today, mode: "Cash" });

    await signInAs("Collector", "Ramesh");
    expect(await deletePaymentAction(payment.id)).toEqual({ ok: false, error: "You don't have permission to do that" });
    expect((await getMembership(member.id))!.paidTotal).toBe(5000);

    await signInAs("Owner", "Sridhar");
    const redirectTo = await deletePaymentAction(payment.id).then(
      () => null,
      (e: { digest?: string }) => e.digest?.split(";")[2],
    );
    expect(redirectTo).toBe("/payments?deleted=1");
    expect((await getMembership(member.id))!.paidTotal).toBe(0);
  });
});

describe("payments at the same moment", () => {
  it("two payments for one member both count towards PaidTotal", async () => {
    const { member } = await setup();
    const pay = (amount: number) => recordPayment({ membershipId: member.id, monthNo: 1, amount, paidOn: today, mode: "Cash" });
    await Promise.all([pay(5000), pay(3000), pay(2000)]);
    const { listPayments } = await import("@/lib/db/payments");
    expect((await getMembership(member.id))!.paidTotal).toBe(10_000);
    expect(await listPayments({ membershipId: member.id })).toHaveLength(3);
  });

  it("can't overpay the chit by sending two payments at once", async () => {
    const { member } = await setup();
    await recordPayment({ membershipId: member.id, monthNo: 1, amount: 95_000, paidOn: today, mode: "Cash" });
    const pay = () => recordPayment({ membershipId: member.id, monthNo: 20, amount: 5000, paidOn: today, mode: "Cash" });
    const results = await Promise.allSettled([pay(), pay()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await getMembership(member.id))!.paidTotal).toBe(100_000);
  });

  it("deleting the same payment twice only takes it off once", async () => {
    const { member } = await setup();
    const { deletePayment } = await import("@/lib/db/payments");
    await recordPayment({ membershipId: member.id, monthNo: 1, amount: 5000, paidOn: today, mode: "Cash" });
    const second = await recordPayment({ membershipId: member.id, monthNo: 2, amount: 4000, paidOn: today, mode: "Cash" });
    const results = await Promise.allSettled([deletePayment(second.id), deletePayment(second.id)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await getMembership(member.id))!.paidTotal).toBe(5000);
  });
});

describe("MemoryDriver transactions", () => {
  it("roll back every write when the callback fails", async () => {
    const db = new MemoryDriver();
    const [kept] = await db.create("T", [{ Name: "kept" }]);
    await expect(
      db.transaction(async (tx) => {
        await tx.create("T", [{ Name: "new" }]);
        await tx.update("T", [{ id: kept!.id, fields: { Name: "changed" } }]);
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    const rows = await db.select("T");
    expect(rows.map((r) => r.fields.Name)).toEqual(["kept"]);
  });
});

describe("payment month and date rules", () => {
  it("records the month(s) the money really went to, not the month picked", async () => {
    const { member } = await setup();
    const first = await recordPayment({ membershipId: member.id, monthNo: 5, amount: 5000, paidOn: today, mode: "Cash" });
    expect([first.monthNo, first.monthTo]).toEqual([1, 1]);
    const second = await recordPayment({ membershipId: member.id, amount: 12_000, paidOn: today, mode: "UPI" });
    expect([second.monthNo, second.monthTo]).toEqual([2, 4]);
    expect(receiptText((await getReceipt(second.id))!)).toContain("For: Months 2–4");
  });

  it("refuses a date more than 30 days before the group started", async () => {
    const { member } = await setup();
    await expect(recordPayment({ membershipId: member.id, amount: 5000, paidOn: addDays(start, -31), mode: "Cash" })).rejects.toThrow(/can't be before/);
    const ok = await recordPayment({ membershipId: member.id, amount: 5000, paidOn: addDays(start, -30), mode: "Cash" });
    expect(ok.paidOn).toBe(addDays(start, -30));
  });

  it("gives every payment a different receipt number", async () => {
    const { member } = await setup();
    const numbers = new Set<string>();
    for (let i = 0; i < 20; i++) numbers.add((await recordPayment({ membershipId: member.id, amount: 1000, paidOn: today, mode: "Cash" })).receiptNo);
    expect(numbers.size).toBe(20);
  });
});
