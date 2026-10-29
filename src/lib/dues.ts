import { addDays, addMonths, daysBetween, daysInMonth, makeISODate, parseISODate } from "./dates";
import type { PaymentStatus } from "@/types";

/**
 * How much each member owes. Pure functions, no I/O, so they are easy to test.
 *
 * Schedule: month N's installment is due on `dueDay` of the Nth calendar month of the
 * group (month 1 = the start month). If that day falls before the start date, month 1
 * is due on the start date itself. A month becomes overdue once its grace days pass.
 * Payments are applied to the oldest unpaid month first.
 */

export interface GroupSchedule {
  startDate: string;
  dueDay: number;
  graceDays: number;
  durationMonths: number;
  monthlyInstallment: number;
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
  const installment = group.monthlyInstallment;
  const due = monthsDue(group, today);
  const overdue = monthsOverdue(group, today);
  const expected = installment * due;
  const outstanding = Math.max(0, expected - paidTotal);
  const overdueAmount = Math.max(0, installment * overdue - paidTotal);

  const fullyPaidMonths = installment > 0 ? Math.floor(paidTotal / installment) : 0;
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
  else if (paidTotal > installment * (due - 1)) status = "partial";
  else status = "due";

  return { expected, outstanding, overdueAmount, daysOverdue, nextUnpaidMonth, status };
}

/** Share (0–100) of the latest due installment collected across a group's members. */
export function currentMonthCollectionPercent(group: GroupSchedule, paidTotals: number[], today: string) {
  const due = monthsDue(group, today);
  if (due === 0 || paidTotals.length === 0) return 0;
  const installment = group.monthlyInstallment;
  const previous = installment * (due - 1);
  const collected = paidTotals.reduce((sum, paid) => sum + Math.min(Math.max(paid - previous, 0), installment), 0);
  return Math.round((collected / (installment * paidTotals.length)) * 100);
}

/**
 * Colour of one cell in the members × months payment grid. Payments fill months oldest
 * first, so month N is covered by whatever is left of PaidTotal after months 1..N-1.
 */
export function monthCellStatus(group: GroupSchedule, paidTotal: number, monthNo: number, today: string): PaymentStatus {
  const installment = group.monthlyInstallment;
  const covered = Math.min(Math.max(paidTotal - installment * (monthNo - 1), 0), installment);
  if (installment > 0 && covered >= installment) return "paid";
  if (covered > 0) return "partial";
  const due = dueDateForMonth(group, monthNo);
  if (due > today) return "upcoming";
  return addDays(due, group.graceDays) < today ? "overdue" : "due";
}
