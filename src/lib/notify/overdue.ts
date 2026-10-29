import type { Customer, Group, Membership, User } from "@/lib/db/types";
import { addDays } from "@/lib/dates";
import { dueDateForMonth, memberDues, type GroupSchedule } from "@/lib/dues";
import type { NotificationSettings } from "@/lib/validation";

/**
 * What the daily check sends, worked out from plain records (pure, no I/O, tested):
 * the owner's overdue report and which customers get a reminder today.
 */

export interface OverdueMember {
  membershipId: string;
  customerId: string;
  name: string;
  phone: string;
  ticketNo: number;
  /** Installments (whole or part) past their grace period. */
  monthsOverdue: number;
  amount: number;
  daysOverdue: number;
}

export interface OverdueGroup {
  groupId: string;
  groupName: string;
  members: OverdueMember[];
  total: number;
}

export interface OverdueReport {
  date: string;
  /** Biggest amount first. */
  groups: OverdueGroup[];
  memberCount: number;
  total: number;
}

/** Every active group's members whose installments are past due day + grace days. */
export function buildOverdueReport(
  { groups, memberships, customers }: { groups: Group[]; memberships: Membership[]; customers: Customer[] },
  today: string,
): OverdueReport {
  const customerById = new Map(customers.map((c) => [c.id, c]));
  const report: OverdueGroup[] = [];
  for (const group of groups) {
    if (group.status !== "Active") continue;
    const members: OverdueMember[] = [];
    for (const m of memberships) {
      if (m.groupId !== group.id) continue;
      const dues = memberDues(group, m.paidTotal, today);
      if (dues.overdueAmount <= 0) continue;
      const customer = customerById.get(m.customerId);
      members.push({
        membershipId: m.id,
        customerId: m.customerId,
        name: customer?.name ?? "Unknown customer",
        phone: customer?.phone ?? "",
        ticketNo: m.ticketNo,
        monthsOverdue: Math.ceil(dues.overdueAmount / group.monthlyInstallment),
        amount: dues.overdueAmount,
        daysOverdue: dues.daysOverdue,
      });
    }
    if (members.length === 0) continue;
    members.sort((a, b) => b.amount - a.amount || a.ticketNo - b.ticketNo);
    report.push({ groupId: group.id, groupName: group.name, members, total: members.reduce((s, m) => s + m.amount, 0) });
  }
  report.sort((a, b) => b.total - a.total || a.groupName.localeCompare(b.groupName));
  return {
    date: today,
    groups: report,
    memberCount: report.reduce((s, g) => s + g.members.length, 0),
    total: report.reduce((s, g) => s + g.total, 0),
  };
}

export type ReminderKind = "before" | "due" | "overdue";

export interface ReminderPlan {
  kind: ReminderKind;
  monthNo: number;
  dueDate: string;
  amount: number;
  daysOverdue: number;
}

/**
 * Whether a member gets a reminder today under the owner's schedule:
 * N days before the due date, on the due date, and every N days while overdue
 * (starting the first day after the grace period).
 */
export function reminderFor(group: GroupSchedule, paidTotal: number, today: string, s: NotificationSettings): ReminderPlan | null {
  const dues = memberDues(group, paidTotal, today);
  const monthNo = dues.nextUnpaidMonth;
  if (!monthNo) return null;
  const dueDate = dueDateForMonth(group, monthNo);

  if (dues.overdueAmount > 0) {
    const every = s.overdueEveryDays;
    if (every > 0 && dues.daysOverdue >= 1 && (dues.daysOverdue - 1) % every === 0) {
      return { kind: "overdue", monthNo, dueDate, amount: dues.overdueAmount, daysOverdue: dues.daysOverdue };
    }
    return null;
  }

  // What's left of that month's installment (it may be part-paid).
  const amount = group.monthlyInstallment * monthNo - paidTotal;
  if (s.remindOnDueDate && dueDate === today) return { kind: "due", monthNo, dueDate, amount, daysOverdue: 0 };
  if (s.remindBeforeDays > 0 && addDays(today, s.remindBeforeDays) === dueDate) {
    return { kind: "before", monthNo, dueDate, amount, daysOverdue: 0 };
  }
  return null;
}

export interface CustomerReminder extends ReminderPlan {
  groupId: string;
  groupName: string;
  customerId: string;
  name: string;
  email: string;
  ticketNo: number;
}

/** Reminders due today, for groups that have customer emails turned on. */
export function customerReminders(
  { groups, memberships, customers }: { groups: Group[]; memberships: Membership[]; customers: Customer[] },
  today: string,
  settings: NotificationSettings,
): CustomerReminder[] {
  const customerById = new Map(customers.map((c) => [c.id, c]));
  const out: CustomerReminder[] = [];
  for (const group of groups) {
    if (group.status !== "Active" || !group.customerReminders) continue;
    for (const m of memberships) {
      if (m.groupId !== group.id) continue;
      const customer = customerById.get(m.customerId);
      if (!customer?.email || !isDeliverable(customer.email)) continue;
      const plan = reminderFor(group, m.paidTotal, today, settings);
      if (!plan) continue;
      out.push({ ...plan, groupId: group.id, groupName: group.name, customerId: customer.id, name: customer.name, email: customer.email, ticketNo: m.ticketNo });
    }
  }
  return out;
}

/** Reserved test domains (RFC 2606), e.g. the seeded "owner@chitfund.test", can never receive mail. */
export function isDeliverable(email: string) {
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  if (!domain.includes(".")) return false;
  return !/\.(test|example|invalid|localhost)$/.test(domain) && !/^example\.(com|net|org)$/.test(domain);
}

/**
 * Who gets the daily report: OWNER_NOTIFY_EMAIL (the owner's Gmail) plus every active
 * user who has "Email overdue reports" on. When OWNER_NOTIFY_EMAIL is set it stands in
 * for owners' login emails.
 */
export function digestRecipients(users: User[], ownerNotifyEmail?: string) {
  const out = new Set<string>();
  const owner = ownerNotifyEmail?.trim().toLowerCase();
  if (owner) out.add(owner);
  for (const u of users) {
    if (!u.active || !u.notifyByEmail) continue;
    if (u.role === "Owner" && owner) continue;
    out.add(u.email.toLowerCase());
  }
  return [...out].filter(isDeliverable);
}
