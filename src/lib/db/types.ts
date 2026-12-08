import type { PaymentMode, Role } from "@/lib/rules";

/** Domain records as the app sees them. Dates are "YYYY-MM-DD"; timestamps are ISO strings. */

export interface User {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  active: boolean;
  notifyByEmail: boolean;
  createdAt: string;
}

export type GroupStatus = "Active" | "Completed";

export interface Group {
  id: string;
  name: string;
  chitValue: number;
  memberLimit: number;
  durationMonths: number;
  monthlyInstallment: number;
  startDate: string;
  dueDay: number;
  graceDays: number;
  status: GroupStatus;
  createdAt: string;
  /** Foreman's commission per auction, % of chit value. */
  commissionPercent: number;
  /** Per-member dividend by month, from that month's auction. */
  dividends: Record<number, number>;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email?: string;
  area?: string;
  address?: string;
  nominee?: string;
  createdAt: string;
}

export interface Membership {
  id: string;
  customerId: string;
  groupId: string;
  ticketNo: number;
  joinedOn: string;
  hasWonAuction: boolean;
  /** Sum of all payments for this membership, kept up to date on every payment write. */
  paidTotal: number;
}

export interface Payment {
  id: string;
  receiptNo: string;
  membershipId: string;
  groupId: string;
  customerId: string;
  /** First month this payment went into (payments fill the oldest unpaid month first). */
  monthNo: number;
  /** Last month it reached; same as monthNo for a single-month payment. */
  monthTo: number;
  amount: number;
  paidOn: string;
  mode: PaymentMode;
  reference?: string;
  recordedById?: string;
  createdAt: string;
}

export interface Auction {
  id: string;
  groupId: string;
  monthNo: number;
  winnerMembershipId: string;
  bidDiscount: number;
  prizeAmountPaid: number;
  auctionDate: string;
  notes?: string;
  enteredById?: string;
  /** Foreman's commission taken from the discount (₹). */
  commission: number;
  /** Each member's share of (discount − commission), off this month's installment (₹). */
  dividend: number;
}

export type NotificationType = "OwnerDigest" | "CustomerReminder" | "Test";

export interface NotificationEntry {
  id: string;
  subject: string;
  type: NotificationType;
  groupId?: string;
  customerId?: string;
  recipient?: string;
  dedupeKey: string;
  sentAt: string;
  /** "Skipped" = shown in the app only, because Gmail isn't set up. */
  status: "Sent" | "Failed" | "Skipped";
  read: boolean;
  detail?: string;
}
