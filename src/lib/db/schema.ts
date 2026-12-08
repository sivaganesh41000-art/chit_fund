/**
 * Database layout: the single source of truth for table and field names.
 * `npm run db:setup` creates exactly this schema in Postgres (column types: sql.ts).
 *
 * The layout started in Airtable, so each table stores linked IDs as plain text
 * (e.g. `GroupId`) next to the old link columns, and totals such as `PaidTotal`
 * are maintained in code.
 */

export const T = {
  users: "Users",
  groups: "Groups",
  customers: "Customers",
  memberships: "Memberships",
  payments: "Payments",
  auctions: "Auctions",
  notifications: "NotificationLog",
  settings: "Settings",
  loginAttempts: "LoginAttempts",
} as const;

export const UserF = {
  name: "Name",
  email: "Email",
  passwordHash: "PasswordHash",
  role: "Role",
  active: "Active",
  notifyByEmail: "NotifyByEmail",
  createdAt: "CreatedAt",
} as const;

export const GroupF = {
  name: "GroupName",
  chitValue: "ChitValue",
  memberLimit: "MemberLimit",
  durationMonths: "DurationMonths",
  monthlyInstallment: "MonthlyInstallment",
  startDate: "StartDate",
  dueDay: "DueDay",
  graceDays: "GraceDays",
  status: "Status",
  createdAt: "CreatedAt",
  /** Foreman's commission per auction, as a % of chit value. */
  commissionPercent: "CommissionPercent",
  /** JSON {"<monthNo>": <per-member dividend>}, rebuilt from Auctions on every auction write. */
  dividends: "Dividends",
} as const;

export const CustomerF = {
  name: "Name",
  phone: "Phone",
  email: "Email",
  area: "Area",
  address: "Address",
  nominee: "Nominee",
  createdAt: "CreatedAt",
} as const;

export const MembershipF = {
  key: "Key",
  customer: "Customer",
  group: "Group",
  customerId: "CustomerId",
  groupId: "GroupId",
  ticketNo: "TicketNo",
  joinedOn: "JoinedOn",
  hasWonAuction: "HasWonAuction",
  paidTotal: "PaidTotal",
} as const;

export const PaymentF = {
  receiptNo: "ReceiptNo",
  membership: "Membership",
  membershipId: "MembershipId",
  groupId: "GroupId",
  customerId: "CustomerId",
  monthNo: "MonthNo",
  /** Last month this payment reached (MonthNo is the first). Empty on old rows. */
  monthTo: "MonthTo",
  amount: "Amount",
  paidOn: "PaidOn",
  mode: "Mode",
  reference: "Reference",
  recordedBy: "RecordedBy",
  recordedById: "RecordedById",
  createdAt: "CreatedAt",
} as const;

export const AuctionF = {
  label: "Label",
  group: "Group",
  groupId: "GroupId",
  monthNo: "MonthNo",
  winner: "Winner",
  winnerMembershipId: "WinnerMembershipId",
  bidDiscount: "BidDiscount",
  prizeAmountPaid: "PrizeAmountPaid",
  auctionDate: "AuctionDate",
  notes: "Notes",
  enteredBy: "EnteredBy",
  enteredById: "EnteredById",
  /** Foreman's commission taken from this auction's discount (₹). */
  commission: "Commission",
  /** Each member's share of (discount − commission), off this month's installment (₹). */
  dividend: "Dividend",
} as const;

export const NotificationF = {
  subject: "Subject",
  type: "Type",
  groupId: "GroupId",
  customerId: "CustomerId",
  recipient: "Recipient",
  dedupeKey: "DedupeKey",
  sentAt: "SentAt",
  status: "Status",
  read: "Read",
  /** Who it went to and how many members it covered, or why sending failed. */
  detail: "Detail",
} as const;

/** One row per setting; `Value` holds JSON (e.g. Key "notifications"). */
export const SettingF = {
  key: "Key",
  value: "Value",
  updatedAt: "UpdatedAt",
} as const;

/**
 * Wrong-password counters shared by every server instance (see lib/auth/throttle.ts).
 * `Key` is a keyed hash of e.g. "pair:<email>|<ip>", so no emails or IPs are stored.
 */
export const LoginAttemptF = {
  key: "Key",
  failures: "Failures",
  firstFailure: "FirstFailure",
  lockedUntil: "LockedUntil",
} as const;

// ---------- Field specs (sql.ts maps each type to a Postgres column type) ----------

export type FieldSpec =
  | { name: string; type: "singleLineText" | "multilineText" | "email" | "phoneNumber" }
  | { name: string; type: "number"; options: { precision: number } }
  | { name: string; type: "currency"; options: { precision: number; symbol: string } }
  | { name: string; type: "date"; options: { dateFormat: { name: "european" } } }
  | {
      name: string;
      type: "dateTime";
      options: {
        dateFormat: { name: "european" };
        timeFormat: { name: "24hour" };
        timeZone: "Asia/Kolkata";
      };
    }
  | { name: string; type: "checkbox"; options: { icon: "check"; color: "greenBright" } }
  | { name: string; type: "singleSelect"; options: { choices: { name: string }[] } }
  | { name: string; type: "multipleRecordLinks"; linksTo: string };

export interface TableSpec {
  name: string;
  /** First field is the table's primary field. */
  fields: FieldSpec[];
}

const text = (name: string): FieldSpec => ({ name, type: "singleLineText" });
const longText = (name: string): FieldSpec => ({ name, type: "multilineText" });
const int = (name: string): FieldSpec => ({ name, type: "number", options: { precision: 0 } });
const rupees = (name: string): FieldSpec => ({ name, type: "currency", options: { precision: 0, symbol: "₹" } });
const date = (name: string): FieldSpec => ({ name, type: "date", options: { dateFormat: { name: "european" } } });
const dateTime = (name: string): FieldSpec => ({
  name,
  type: "dateTime",
  options: { dateFormat: { name: "european" }, timeFormat: { name: "24hour" }, timeZone: "Asia/Kolkata" },
});
const checkbox = (name: string): FieldSpec => ({ name, type: "checkbox", options: { icon: "check", color: "greenBright" } });
const select = (name: string, choices: string[]): FieldSpec => ({
  name,
  type: "singleSelect",
  options: { choices: choices.map((c) => ({ name: c })) },
});
const link = (name: string, linksTo: string): FieldSpec => ({ name, type: "multipleRecordLinks", linksTo });

export const SCHEMA: TableSpec[] = [
  {
    name: T.users,
    fields: [
      text(UserF.name),
      { name: UserF.email, type: "email" },
      text(UserF.passwordHash),
      select(UserF.role, ["Owner", "Collector"]),
      checkbox(UserF.active),
      checkbox(UserF.notifyByEmail),
      dateTime(UserF.createdAt),
    ],
  },
  {
    name: T.groups,
    fields: [
      text(GroupF.name),
      rupees(GroupF.chitValue),
      int(GroupF.memberLimit),
      int(GroupF.durationMonths),
      rupees(GroupF.monthlyInstallment),
      date(GroupF.startDate),
      int(GroupF.dueDay),
      int(GroupF.graceDays),
      select(GroupF.status, ["Active", "Completed"]),
      dateTime(GroupF.createdAt),
      { name: GroupF.commissionPercent, type: "number", options: { precision: 2 } },
      longText(GroupF.dividends),
    ],
  },
  {
    name: T.customers,
    fields: [
      text(CustomerF.name),
      { name: CustomerF.phone, type: "phoneNumber" },
      { name: CustomerF.email, type: "email" },
      text(CustomerF.area),
      longText(CustomerF.address),
      text(CustomerF.nominee),
      dateTime(CustomerF.createdAt),
    ],
  },
  {
    name: T.memberships,
    fields: [
      text(MembershipF.key),
      link(MembershipF.customer, T.customers),
      link(MembershipF.group, T.groups),
      text(MembershipF.customerId),
      text(MembershipF.groupId),
      int(MembershipF.ticketNo),
      date(MembershipF.joinedOn),
      checkbox(MembershipF.hasWonAuction),
      rupees(MembershipF.paidTotal),
    ],
  },
  {
    name: T.payments,
    fields: [
      text(PaymentF.receiptNo),
      link(PaymentF.membership, T.memberships),
      text(PaymentF.membershipId),
      text(PaymentF.groupId),
      text(PaymentF.customerId),
      int(PaymentF.monthNo),
      int(PaymentF.monthTo),
      rupees(PaymentF.amount),
      date(PaymentF.paidOn),
      select(PaymentF.mode, ["Cash", "UPI", "Bank"]),
      text(PaymentF.reference),
      link(PaymentF.recordedBy, T.users),
      text(PaymentF.recordedById),
      dateTime(PaymentF.createdAt),
    ],
  },
  {
    name: T.auctions,
    fields: [
      text(AuctionF.label),
      link(AuctionF.group, T.groups),
      text(AuctionF.groupId),
      int(AuctionF.monthNo),
      link(AuctionF.winner, T.memberships),
      text(AuctionF.winnerMembershipId),
      rupees(AuctionF.bidDiscount),
      rupees(AuctionF.prizeAmountPaid),
      date(AuctionF.auctionDate),
      longText(AuctionF.notes),
      link(AuctionF.enteredBy, T.users),
      text(AuctionF.enteredById),
      rupees(AuctionF.commission),
      rupees(AuctionF.dividend),
    ],
  },
  {
    name: T.notifications,
    fields: [
      text(NotificationF.subject),
      select(NotificationF.type, ["OwnerDigest", "CustomerReminder", "Test"]),
      text(NotificationF.groupId),
      text(NotificationF.customerId),
      { name: NotificationF.recipient, type: "email" },
      text(NotificationF.dedupeKey),
      dateTime(NotificationF.sentAt),
      select(NotificationF.status, ["Sent", "Failed", "Skipped"]),
      checkbox(NotificationF.read),
      longText(NotificationF.detail),
    ],
  },
  {
    name: T.settings,
    fields: [text(SettingF.key), longText(SettingF.value), dateTime(SettingF.updatedAt)],
  },
  {
    name: T.loginAttempts,
    fields: [text(LoginAttemptF.key), int(LoginAttemptF.failures), dateTime(LoginAttemptF.firstFailure), dateTime(LoginAttemptF.lockedUntil)],
  },
];
