import { getNotificationSettings, listCustomers, listGroups, listMemberships, listUsers } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { getMailer } from "@/lib/notify/mailer";
import { buildOverdueReport, customerReminders, digestRecipients, isDeliverable } from "@/lib/notify/overdue";
import { appUrl } from "@/lib/notify/run";
import type { NotificationSettings } from "@/lib/validation";

export interface RecipientRow {
  email: string;
  who: string;
  included: boolean;
  note?: string;
}

export interface NotificationOverview {
  gmail: { configured: boolean; from?: string };
  /** Vercel Cron only calls the endpoint when CRON_SECRET is set. */
  cronReady: boolean;
  appUrl?: string;
  recipients: RecipientRow[];
  recipientCount: number;
  settings: NotificationSettings;
  today: { groups: number; members: number; total: number; reminders: number };
  reminderGroups: { id: string; name: string }[];
  membersWithEmail: number;
}

/** Everything More → Notifications & email shows: setup status, who gets what, today's numbers. */
export async function getNotificationOverview(today = todayISO()): Promise<NotificationOverview> {
  const [users, settings, groups, memberships, customers] = await Promise.all([
    listUsers(),
    getNotificationSettings(),
    listGroups(),
    listMemberships(),
    listCustomers(),
  ]);
  const ownerEmail = process.env.OWNER_NOTIFY_EMAIL?.trim().toLowerCase() || undefined;

  const rows: RecipientRow[] = [];
  if (ownerEmail) {
    rows.push({
      email: ownerEmail,
      who: "Owner · OWNER_NOTIFY_EMAIL",
      included: isDeliverable(ownerEmail),
      note: isDeliverable(ownerEmail) ? undefined : "Not a real address",
    });
  }
  for (const u of users) {
    if (!u.active || !u.notifyByEmail) continue;
    const who = `${u.name} · ${u.role}`;
    if (u.role === "Owner" && ownerEmail) {
      rows.push({ email: u.email, who, included: false, note: "Uses OWNER_NOTIFY_EMAIL instead" });
    } else {
      const ok = isDeliverable(u.email);
      rows.push({ email: u.email, who, included: ok, note: ok ? undefined : "Test address, can't receive email" });
    }
  }

  const data = { groups, memberships, customers };
  const report = buildOverdueReport(data, today);
  const reminderGroups = groups.filter((g) => g.status === "Active" && g.customerReminders);
  const reminderGroupIds = new Set(reminderGroups.map((g) => g.id));
  const email = new Map(customers.map((c) => [c.id, c.email]));
  const mailer = getMailer();

  return {
    gmail: { configured: !!mailer, from: mailer?.from },
    cronReady: !!process.env.CRON_SECRET,
    appUrl: appUrl(),
    recipients: rows,
    recipientCount: digestRecipients(users, ownerEmail).length,
    settings,
    today: {
      groups: report.groups.length,
      members: report.memberCount,
      total: report.total,
      reminders: customerReminders(data, today, settings).length,
    },
    reminderGroups: reminderGroups.map((g) => ({ id: g.id, name: g.name })),
    membersWithEmail: memberships.filter((m) => {
      const address = email.get(m.customerId);
      return reminderGroupIds.has(m.groupId) && !!address && isDeliverable(address);
    }).length,
  };
}
