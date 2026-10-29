/**
 * Business rules agreed with the client. Change them here only;
 * forms, API validation and the Airtable layer all read from this file.
 */
export const MIN_MEMBERS = 10;
export const MAX_MEMBERS = 50;

/** Largest chit value a group can have: ₹1 crore. */
export const MAX_CHIT_VALUE = 1_00_00_000;

export const DEFAULT_GRACE_DAYS = 3;
export const DEFAULT_DUE_DAY = 5;

export const PAYMENT_MODES = ["Cash", "UPI", "Bank"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const ROLES = ["Owner", "Collector"] as const;
export type Role = (typeof ROLES)[number];

/** The daily overdue check (vercel.json runs it at 03:30 UTC). */
export const DAILY_CHECK_TIME = "9:00 AM IST";
