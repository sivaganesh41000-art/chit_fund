import { amountForMonth, amountThroughMonth, dueDateForMonth, memberDues, totalChitAmount, type GroupSchedule } from "./dues";

/**
 * Everything the "Record payment" sheet needs about one member of one group.
 * Built on the server (group page, profile, payments search) and passed to the client.
 */
export interface PaymentTarget {
  membershipId: string;
  customerName: string;
  customerPhone: string;
  groupName: string;
  ticketNo: number;
  paidTotal: number;
  schedule: GroupSchedule;
}

export interface PaymentDefaults {
  /** Oldest month not fully paid, or null if the whole chit is paid. */
  month: number | null;
  /** What's left to clear that month (handles part-payments). */
  monthRemainder: number;
  /** Everything due up to today. */
  outstanding: number;
  /** Everything left for the whole chit — the most a payment may be. */
  remainingTotal: number;
}

/** Payments fill months oldest-first, so suggest the oldest unpaid month and what clears it. */
export function paymentDefaults(t: PaymentTarget, today: string): PaymentDefaults {
  const dues = memberDues(t.schedule, t.paidTotal, today);
  const month = dues.nextUnpaidMonth;
  const paidIntoMonth = month ? t.paidTotal - amountThroughMonth(t.schedule, month - 1) : 0;
  return {
    month,
    monthRemainder: month ? Math.max(0, amountForMonth(t.schedule, month) - paidIntoMonth) : 0,
    outstanding: dues.outstanding,
    remainingTotal: Math.max(0, totalChitAmount(t.schedule) - t.paidTotal),
  };
}

/** "Month 6 · Oct 2026" style labels for the month picker. */
export function monthOptions(schedule: GroupSchedule) {
  const fmt = new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
  return Array.from({ length: schedule.durationMonths }, (_, i) => {
    const no = i + 1;
    return { no, label: `Month ${no} · ${fmt.format(new Date(`${dueDateForMonth(schedule, no)}T00:00:00Z`))}` };
  });
}
