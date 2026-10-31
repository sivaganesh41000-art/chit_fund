import type { Customer, Group, Membership, User } from "@/lib/db/types";
import { memberDues, monthsFullyPaid, monthsOverdue } from "@/lib/dues";

/**
 * What the daily check sends, worked out from plain records (pure, no I/O, tested):
 * the owner's overdue report.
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
        monthsOverdue: Math.max(0, monthsOverdue(group, today) - monthsFullyPaid(group, m.paidTotal)),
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
