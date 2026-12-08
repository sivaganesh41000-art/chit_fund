import { addDays, addMonths, daysBetween, daysInMonth, makeISODate, parseISODate } from "./dates";
import type { PaymentStatus } from "@/types";

/**
 * How much each member owes. Pure functions, no I/O, so they are easy to test.
 *
 * Schedule: month N's installment is due on `dueDay` of the Nth calendar month of the
 * group (month 1 = the start month). If that day falls before the start date, month 1
 * is due on the start date itself. A month becomes overdue once its grace days pass.
 * Payments are applied to the oldest unpaid month first.
 *
 * Dividends: after a month's auction, each member's share of (bid discount − foreman's
 * commission) comes off that month's installment, so month amounts can differ.
 */

export interface GroupSchedule {
  startDate: string;
  dueDay: number;
  graceDays: number;
  durationMonths: number;
  monthlyInstallment: number;
  /** Per-member dividend by month number, from that month's auction. */
  dividends?: Record<number, number>;
}

/** What one member owes for month N: the installment less that month's dividend. */
export function amountForMonth(group: GroupSchedule, monthNo: number) {
  return Math.max(0, group.monthlyInstallment - (group.dividends?.[monthNo] ?? 0));
}

/**
 * How an auction's bid discount is split: the foreman's commission (a % of chit value,
 * never more than the discount) and what's left, shared equally by every member as a
 * dividend off that month's installment. Odd rupees left over stay with the foreman.
 */
export function splitDiscount(a: {
  chitValue: number;
  commissionPercent: number;
  bidDiscount: number;
  memberCount: number;
  monthlyInstallment: number;
}) {
  const commission = Math.min(a.bidDiscount, Math.round((a.chitValue * a.commissionPercent) / 100));
  const pool = a.bidDiscount - commission;
  const dividend = a.memberCount > 0 ? Math.min(Math.floor(pool / a.memberCount), a.monthlyInstallment) : 0;
  return { commission, dividend };
}

/** Total owed for months 1..N. */
export function amountThroughMonth(group: GroupSchedule, monthNo: number) {
  let total = 0;
  for (let n = 1; n <= Math.min(monthNo, group.durationMonths); n++) total += amountForMonth(group, n);
  return total;
}

/** Total owed for the whole chit. */
export function totalChitAmount(group: GroupSchedule) {
  return amountThroughMonth(group, group.durationMonths);
}

/** Months fully covered by `paidTotal`, filling the oldest first. */
export function monthsFullyPaid(group: GroupSchedule, paidTotal: number) {
  let n = 0;
  while (n < group.durationMonths && amountThroughMonth(group, n + 1) <= paidTotal) n++;
  return n;
}

/**
 * Which months a payment of `amount` lands in, given what was paid before it.
 * Payments fill the oldest unpaid month first, so this is the truth for receipts.
 */
export function monthsCoveredBy(group: GroupSchedule, paidBefore: number, amount: number) {
  const from = Math.min(monthsFullyPaid(group, paidBefore) + 1, group.durationMonths);
  let to = from;
  while (to < group.durationMonths && amountThroughMonth(group, to) < paidBefore + amount) to++;
  return { from, to };
}

/** "Month 3" or "Months 3–5" */
export function monthRangeLabel(from: number, to?: number) {
  return to && to !== from ? `Months ${from}–${to}` : `Month ${from}`;
}

/** Payments may be taken up to this many days before a group starts (an advance at sign-up). */
export const ADVANCE_DAYS_BEFORE_START = 30;

/** Earliest date a payment for this group may be dated. */
export function earliestPaymentDate(group: Pick<GroupSchedule, "startDate">) {
  return addDays(group.startDate, -ADVANCE_DAYS_BEFORE_START);
}

export function dueDateForMonth(group: GroupSchedule, monthNo: number) {
  const start = parseISODate(group.startDate);
  const { year, month } = addMonths(start.year, start.month, monthNo - 1);
  const due = makeISODate(year, month, Math.min(group.dueDay, daysInMonth(year, month)));
  return due < group.startDate ? group.startDate : due;
}

/** Number of installments whose due date is on or before `today`. */
export function monthsDue(group: GroupSchedule, today: string) {
  let n = 0;
  while (n < group.durationMonths && dueDateForMonth(group, n + 1) <= today) n++;
  return n;
}

/** Number of installments whose grace period ended before `today`. */
export function monthsOverdue(group: GroupSchedule, today: string) {
  let n = 0;
  while (n < group.durationMonths && addDays(dueDateForMonth(group, n + 1), group.graceDays) < today) n++;
  return n;
}

/** The chit month the group is in by calendar ("Month 8 of 20"), clamped to 1..duration. */
export function currentMonthNo(group: Pick<GroupSchedule, "startDate" | "durationMonths">, today: string) {
  const start = parseISODate(group.startDate);
  const now = parseISODate(today);
  const diff = (now.year - start.year) * 12 + (now.month - start.month) + 1;
  return Math.min(Math.max(diff, 1), group.durationMonths);
}

export interface MemberDues {
  /** Total that should have been paid by today. */
  expected: number;
  /** Still unpaid out of `expected` (includes amounts still inside the grace period). */
  outstanding: number;
  /** Unpaid amount whose grace period is over. */
  overdueAmount: number;
  /** Days since the oldest overdue installment's grace period ended. */
  daysOverdue: number;
  /** Oldest month not fully paid (what the payment form should pre-select). */
  nextUnpaidMonth: number | null;
  status: PaymentStatus;
}

export function memberDues(group: GroupSchedule, paidTotal: number, today: string): MemberDues {
  const due = monthsDue(group, today);
  const overdue = monthsOverdue(group, today);
  const expected = amountThroughMonth(group, due);
  const outstanding = Math.max(0, expected - paidTotal);
  const overdueAmount = Math.max(0, amountThroughMonth(group, overdue) - paidTotal);

  const fullyPaidMonths = monthsFullyPaid(group, paidTotal);
  const nextUnpaidMonth = fullyPaidMonths < group.durationMonths ? fullyPaidMonths + 1 : null;

  let daysOverdue = 0;
  if (overdueAmount > 0 && nextUnpaidMonth) {
    const graceEnd = addDays(dueDateForMonth(group, nextUnpaidMonth), group.graceDays);
    daysOverdue = Math.max(0, daysBetween(graceEnd, today));
  }

  let status: PaymentStatus;
  if (due === 0) status = "upcoming";
  else if (outstanding === 0) status = "paid";
  else if (overdueAmount > 0) status = "overdue";
  else if (paidTotal > amountThroughMonth(group, due - 1)) status = "partial";
  else status = "due";

  return { expected, outstanding, overdueAmount, daysOverdue, nextUnpaidMonth, status };
}

/** Share (0–100) of the latest due installment collected across a group's members. */
export function currentMonthCollectionPercent(group: GroupSchedule, paidTotals: number[], today: string) {
  const due = monthsDue(group, today);
  if (due === 0 || paidTotals.length === 0) return 0;
  const amount = amountForMonth(group, due);
  if (amount === 0) return 100;
  const previous = amountThroughMonth(group, due - 1);
  const collected = paidTotals.reduce((sum, paid) => sum + Math.min(Math.max(paid - previous, 0), amount), 0);
  return Math.round((collected / (amount * paidTotals.length)) * 100);
}

/**
 * Colour of one cell in the members × months payment grid. Payments fill months oldest
 * first, so month N is covered by whatever is left of PaidTotal after months 1..N-1.
 */
export function monthCellStatus(group: GroupSchedule, paidTotal: number, monthNo: number, today: string): PaymentStatus {
  const amount = amountForMonth(group, monthNo);
  const covered = Math.min(Math.max(paidTotal - amountThroughMonth(group, monthNo - 1), 0), amount);
  if (covered >= amount) return "paid";
  if (covered > 0) return "partial";
  const due = dueDateForMonth(group, monthNo);
  if (due > today) return "upcoming";
  return addDays(due, group.graceDays) < today ? "overdue" : "due";
}
