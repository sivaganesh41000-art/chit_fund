import { randomInt } from "node:crypto";
import { formatDate } from "@/lib/format";
import { todayISO } from "@/lib/dates";
import { earliestPaymentDate, monthsCoveredBy, totalChitAmount } from "@/lib/dues";
import type { PaymentMode } from "@/lib/rules";
import { paymentInputSchema, type PaymentInput } from "@/lib/validation";
import { ACTIVITY_TTL_MS, cached, invalidate } from "./cache";
import { getDriver } from "./connection";
import type { Filter, StoredRecord } from "./driver";
import { DomainError, parseInput } from "./errors";
import { linkTo, nowISO, num, optStr, str } from "./fields";
import { getGroup } from "./groups";
import { toMembership } from "./memberships";
import { MembershipF, PaymentF, T } from "./schema";
import type { Payment } from "./types";

const TAG = "payments";
/** Payments change members' PaidTotal, so the memberships cache must be dropped too. */
const MEMBERSHIPS_TAG = "memberships";

function toPayment({ id, fields: f }: StoredRecord): Payment {
  return {
    id,
    receiptNo: str(f[PaymentF.receiptNo]),
    membershipId: str(f[PaymentF.membershipId]),
    groupId: str(f[PaymentF.groupId]),
    customerId: str(f[PaymentF.customerId]),
    monthNo: num(f[PaymentF.monthNo]),
    monthTo: num(f[PaymentF.monthTo]) || num(f[PaymentF.monthNo]),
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

/** No 0/O or 1/I/L, so a number read out over the phone can't be misheard. */
const RECEIPT_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** "R261126-7KQ4XM": the date plus 6 random characters (~900 million per day). */
function receiptNumber(paidOn: string) {
  const stamp = paidOn.slice(2, 10).replace(/-/g, "");
  const random = Array.from({ length: 6 }, () => RECEIPT_ALPHABET[randomInt(RECEIPT_ALPHABET.length)]).join("");
  return `R${stamp}-${random}`;
}

/** Postgres "unique_violation": only the receipt number has a unique index on Payments. */
const isDuplicateReceipt = (error: unknown) => (error as { code?: string } | null)?.code === "23505";

/** One payment, read fresh (receipts must never show a deleted or stale entry). */
export async function getPayment(id: string): Promise<Payment | null> {
  const db = await getDriver();
  const row = await db.find(T.payments, id);
  return row ? toPayment(row) : null;
}

/** Record a (full or partial) payment and add it to the member's running total. */
export async function recordPayment(input: PaymentInput): Promise<Payment> {
  const data = parseInput(paymentInputSchema, input);
  if (data.paidOn > todayISO()) {
    throw new DomainError("VALIDATION", "Payment date can't be in the future", "paidOn");
  }
  const db = await getDriver();
  const first = await db.find(T.memberships, data.membershipId);
  if (!first) throw new DomainError("NOT_FOUND", "Member not found");
  const group = await getGroup(toMembership(first).groupId);
  if (!group) throw new DomainError("NOT_FOUND", "Group not found");
  const earliest = earliestPaymentDate(group);
  if (data.paidOn < earliest) {
    throw new DomainError("VALIDATION", `Payment date can't be before ${formatDate(earliest)} (30 days before this group started)`, "paidOn");
  }

  // One transaction with the member row locked: two payments for the same member at the
  // same moment queue up instead of both adding to the same old total, and if anything
  // fails half-way neither the payment nor the new total is saved.
  const save = () => db.transaction(async (tx) => {
    const row = await tx.findForUpdate(T.memberships, data.membershipId);
    if (!row) throw new DomainError("NOT_FOUND", "Member not found");
    const member = toMembership(row);

    // Catches typos like ₹50,000 for ₹5,000: nobody pays more than the whole chit still owes.
    const remaining = totalChitAmount(group) - member.paidTotal;
    if (data.amount > remaining) {
      throw new DomainError(
        "VALIDATION",
        remaining <= 0 ? "This member has already paid the full chit" : `That's more than the ₹${remaining.toLocaleString("en-IN")} left for the whole chit`,
        "amount",
      );
    }

    // The month(s) this money really goes to: payments always fill the oldest unpaid month first.
    const months = monthsCoveredBy(group, member.paidTotal, data.amount);

    const [payment] = await tx.create(T.payments, [
      {
        [PaymentF.receiptNo]: receiptNumber(data.paidOn),
        [PaymentF.membership]: linkTo(member.id),
        [PaymentF.membershipId]: member.id,
        [PaymentF.groupId]: member.groupId,
        [PaymentF.customerId]: member.customerId,
        [PaymentF.monthNo]: months.from,
        [PaymentF.monthTo]: months.to,
        [PaymentF.amount]: data.amount,
        [PaymentF.paidOn]: data.paidOn,
        [PaymentF.mode]: data.mode,
        [PaymentF.reference]: data.reference,
        [PaymentF.recordedBy]: linkTo(data.recordedById),
        [PaymentF.recordedById]: data.recordedById,
        [PaymentF.createdAt]: nowISO(),
      },
    ]);
    await tx.update(T.memberships, [{ id: member.id, fields: { [MembershipF.paidTotal]: member.paidTotal + data.amount } }]);
    return payment!;
  });
  // A clashing receipt number rolls the whole save back; try again with a new number.
  let created;
  for (let attempt = 1; ; attempt++) {
    try {
      created = await save();
      break;
    } catch (error) {
      if (!isDuplicateReceipt(error) || attempt >= 3) throw error;
    }
  }
  invalidate(TAG, MEMBERSHIPS_TAG);
  return toPayment(created);
}

/** Owner correction: delete a wrong entry and take it back out of the running total. */
export async function deletePayment(id: string) {
  const db = await getDriver();
  await db.transaction(async (tx) => {
    // Locking the payment too means two "delete" taps can't both subtract it.
    const row = await tx.findForUpdate(T.payments, id);
    if (!row) throw new DomainError("NOT_FOUND", "Payment not found");
    const payment = toPayment(row);
    const memberRow = await tx.findForUpdate(T.memberships, payment.membershipId);
    await tx.destroy(T.payments, [id]);
    if (memberRow) {
      const member = toMembership(memberRow);
      await tx.update(T.memberships, [
        { id: member.id, fields: { [MembershipF.paidTotal]: Math.max(0, member.paidTotal - payment.amount) } },
      ]);
    }
  });
  invalidate(TAG, MEMBERSHIPS_TAG);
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
