import { todayISO } from "@/lib/dates";
import { totalChitAmount } from "@/lib/dues";
import type { PaymentMode } from "@/lib/rules";
import { paymentInputSchema, type PaymentInput } from "@/lib/validation";
import { ACTIVITY_TTL_MS, cached, invalidate } from "./cache";
import { getDriver } from "./connection";
import type { Filter, StoredRecord } from "./driver";
import { DomainError, parseInput } from "./errors";
import { linkTo, nowISO, num, optStr, str } from "./fields";
import { getGroup } from "./groups";
import { toMembership, writeMembership } from "./memberships";
import { MembershipF, PaymentF, T } from "./schema";
import type { Payment } from "./types";

const TAG = "payments";

function toPayment({ id, fields: f }: StoredRecord): Payment {
  return {
    id,
    receiptNo: str(f[PaymentF.receiptNo]),
    membershipId: str(f[PaymentF.membershipId]),
    groupId: str(f[PaymentF.groupId]),
    customerId: str(f[PaymentF.customerId]),
    monthNo: num(f[PaymentF.monthNo]),
    amount: num(f[PaymentF.amount]),
    paidOn: str(f[PaymentF.paidOn]),
    mode: (str(f[PaymentF.mode]) || "Cash") as PaymentMode,
    reference: optStr(f[PaymentF.reference]),
    recordedById: optStr(f[PaymentF.recordedById]),
    createdAt: str(f[PaymentF.createdAt]),
  };
}

const READ_FIELDS = Object.values(PaymentF).filter(
  (f) => f !== PaymentF.membership && f !== PaymentF.recordedBy,
);

export interface PaymentQuery {
  groupId?: string;
  membershipId?: string;
  customerId?: string;
  /** Inclusive "YYYY-MM-DD" range on PaidOn. */
  from?: string;
  to?: string;
}

/** Payments are the biggest table, so they are always fetched with a filter. */
export function listPayments(query: PaymentQuery): Promise<Payment[]> {
  const parts: Filter[] = [];
  if (query.groupId) parts.push({ field: PaymentF.groupId, eq: query.groupId });
  if (query.membershipId) parts.push({ field: PaymentF.membershipId, eq: query.membershipId });
  if (query.customerId) parts.push({ field: PaymentF.customerId, eq: query.customerId });
  if (query.from || query.to) parts.push({ field: PaymentF.paidOn, from: query.from, to: query.to });
  if (parts.length === 0) throw new Error("listPayments needs at least one filter");

  const key = `payments:${JSON.stringify(query)}`;
  return cached(key, [TAG], ACTIVITY_TTL_MS, async () => {
    const db = await getDriver();
    const rows = await db.select(T.payments, {
      filter: { and: parts },
      fields: READ_FIELDS,
      sort: [{ field: PaymentF.paidOn, direction: "desc" }],
    });
    return rows.map(toPayment);
  });
}

function receiptNumber(paidOn: string) {
  const stamp = paidOn.slice(2, 10).replace(/-/g, "");
  const random = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, "0");
  return `R${stamp}-${random}`;
}

/** One payment, read fresh (receipts must never show a deleted or stale entry). */
export async function getPayment(id: string): Promise<Payment | null> {
  const db = await getDriver();
  const row = await db.find(T.payments, id);
  return row ? toPayment(row) : null;
}

/** Record a (full or partial) payment and add it to the member's running total. */
export async function recordPayment(input: PaymentInput): Promise<Payment> {
  const data = parseInput(paymentInputSchema, input);
  const db = await getDriver();
  const row = await db.find(T.memberships, data.membershipId);
  if (!row) throw new DomainError("NOT_FOUND", "Member not found");
  const member = toMembership(row);

  const group = await getGroup(member.groupId);
  if (!group) throw new DomainError("NOT_FOUND", "Group not found");
  if (data.monthNo > group.durationMonths) {
    throw new DomainError("VALIDATION", `Month must be between 1 and ${group.durationMonths}`, "monthNo");
  }
  if (data.paidOn > todayISO()) {
    throw new DomainError("VALIDATION", "Payment date can't be in the future", "paidOn");
  }
  // Catches typos like ₹50,000 for ₹5,000: nobody pays more than the whole chit still owes.
  const remaining = totalChitAmount(group) - member.paidTotal;
  if (data.amount > remaining) {
    throw new DomainError(
      "VALIDATION",
      remaining <= 0 ? "This member has already paid the full chit" : `That's more than the ₹${remaining.toLocaleString("en-IN")} left for the whole chit`,
      "amount",
    );
  }

  const [created] = await db.create(T.payments, [
    {
      [PaymentF.receiptNo]: receiptNumber(data.paidOn),
      [PaymentF.membership]: linkTo(member.id),
      [PaymentF.membershipId]: member.id,
      [PaymentF.groupId]: member.groupId,
      [PaymentF.customerId]: member.customerId,
      [PaymentF.monthNo]: data.monthNo,
      [PaymentF.amount]: data.amount,
      [PaymentF.paidOn]: data.paidOn,
      [PaymentF.mode]: data.mode,
      [PaymentF.reference]: data.reference,
      [PaymentF.recordedBy]: linkTo(data.recordedById),
      [PaymentF.recordedById]: data.recordedById,
      [PaymentF.createdAt]: nowISO(),
    },
  ]);
  await writeMembership(member.id, { paidTotal: member.paidTotal + data.amount });
  invalidate(TAG);
  return toPayment(created!);
}

/** Owner correction: delete a wrong entry and take it back out of the running total. */
export async function deletePayment(id: string) {
  const db = await getDriver();
  const row = await db.find(T.payments, id);
  if (!row) throw new DomainError("NOT_FOUND", "Payment not found");
  const payment = toPayment(row);
  const memberRow = await db.find(T.memberships, payment.membershipId);
  await db.destroy(T.payments, [id]);
  if (memberRow) {
    const member = toMembership(memberRow);
    await writeMembership(member.id, { paidTotal: Math.max(0, member.paidTotal - payment.amount) });
  }
  invalidate(TAG);
}

/**
 * Rebuild every member's PaidTotal from the Payments table. Run this after editing
 * payments directly in the database (`npm run db:recalc`). Returns how many were fixed.
 */
export async function recalculatePaidTotals() {
  const db = await getDriver();
  const [payments, members] = await Promise.all([
    db.select(T.payments, { fields: [PaymentF.membershipId, PaymentF.amount] }),
    db.select(T.memberships, { fields: [MembershipF.paidTotal] }),
  ]);
  const totals = new Map<string, number>();
  for (const p of payments) {
    const id = str(p.fields[PaymentF.membershipId]);
    totals.set(id, (totals.get(id) ?? 0) + num(p.fields[PaymentF.amount]));
  }
  const fixes = members
    .filter((m) => num(m.fields[MembershipF.paidTotal]) !== (totals.get(m.id) ?? 0))
    .map((m) => ({ id: m.id, fields: { [MembershipF.paidTotal]: totals.get(m.id) ?? 0 } }));
  if (fixes.length) await db.update(T.memberships, fixes);
  invalidate("memberships", TAG);
  return fixes.length;
}
