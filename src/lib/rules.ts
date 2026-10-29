/**
 * Business rules agreed with the client. Change them here only;
 * forms, API validation and the Airtable layer all read from this file.
 */
export const MIN_MEMBERS = 20;
export const MAX_MEMBERS = 50;

export const DEFAULT_GRACE_DAYS = 3;
export const DEFAULT_DUE_DAY = 5;

export const PAYMENT_MODES = ["Cash", "UPI", "Bank"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const ROLES = ["Owner", "Collector"] as const;
export type Role = (typeof ROLES)[number];

/** The daily overdue check (vercel.json runs it at 03:30 UTC). */
export const DAILY_CHECK_TIME = "9:00 AM IST";

/** Customer reminder schedule until the owner changes it under More → Notifications & email. */
export const DEFAULT_REMINDERS = {
  /** Remind this many days before an installment is due (0 = off). */
  remindBeforeDays: 2,
  remindOnDueDate: true,
  /** While overdue, remind every N days (0 = off). */
  overdueEveryDays: 3,
};
