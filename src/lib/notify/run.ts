import "server-only";
import {
  DomainError,
  findNotificationsByKeys,
  getNotificationSettings,
  listCustomers,
  listGroups,
  listMemberships,
  listUsers,
  logNotification,
  saveNotifications,
  type NewNotification,
  type NotificationEntry,
} from "@/lib/db";
import { nowISO } from "@/lib/db/fields";
import { todayISO } from "@/lib/dates";
import { formatINR } from "@/lib/format";
import { customerReminderEmail, overdueReportEmail, testEmail } from "./emails";
import { describeSendError, getMailer } from "./mailer";
import { buildOverdueReport, customerReminders, digestRecipients, type OverdueGroup } from "./overdue";

/** Link used in emails: APP_URL, or the Vercel production URL. */
export function appUrl() {
  const explicit = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (explicit) return explicit;
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return vercel ? `https://${vercel}` : undefined;
}

export type DigestStatus = "sent" | "already-sent" | "nothing-overdue" | "no-recipients" | "not-configured" | "failed";

export interface RunResult {
  date: string;
  digest: { status: DigestStatus; recipients: string[]; groups: number; members: number; total: number; error?: string };
  reminders: { due: number; sent: number; failed: number; alreadySent: number; notConfigured: boolean };
}

const digestKey = (date: string, groupId: string) => `digest|${date}|${groupId}`;
const reminderKey = (date: string, groupId: string, customerId: string) => `reminder|${date}|${groupId}|${customerId}`;
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** "Ravi Kumar ₹10,000, Suresh Pandian ₹5,000 +2 more" */
function topMembers(g: OverdueGroup) {
  const names = g.members.slice(0, 3).map((m) => `${m.name} ${formatINR(m.amount)}`);
  const more = g.members.length - names.length;
  return `${names.join(", ")}${more > 0 ? ` +${more} more` : ""}`;
}

/** Run up to `limit` sends at a time (Gmail is slow per message, the cron has ~60s). */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>) {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]!);
      }
    }),
  );
  return out;
}

/** A retry keeps the old entry's read state unless the outcome changed (e.g. Skipped → Sent). */
function retryOf(existing: NotificationEntry | undefined, entry: NewNotification) {
  return {
    existingId: existing?.id,
    entry: { ...entry, read: existing ? existing.read && existing.status === entry.status : entry.read },
  };
}

/**
 * The daily check (cron at 9:00 AM IST, or "Run check now"). Safe to run any number of
 * times a day: each group's report and each customer's reminder is sent at most once per
 * day, and every attempt is logged in NotificationLog, which also feeds the in-app bell.
 */
export async function runOverdueCheck(today = todayISO()): Promise<RunResult> {
  const [groups, memberships, customers, users, settings] = await Promise.all([
    listGroups(),
    listMemberships(),
    listCustomers(),
    listUsers(),
    getNotificationSettings(),
  ]);
  const data = { groups, memberships, customers };
  const report = buildOverdueReport(data, today);
  const reminders = customerReminders(data, today, settings);
  const recipients = digestRecipients(users, process.env.OWNER_NOTIFY_EMAIL);
  const mailer = getMailer();
  const url = appUrl();

  const existing = await findNotificationsByKeys([
    ...report.groups.map((g) => digestKey(today, g.groupId)),
    ...reminders.map((r) => reminderKey(today, r.groupId, r.customerId)),
  ]);

  // ---- Owner report: one email covering every group not yet reported today ----
  const pending = report.groups.filter((g) => existing.get(digestKey(today, g.groupId))?.status !== "Sent");
  const toSend = {
    ...report,
    groups: pending,
    memberCount: pending.reduce((s, g) => s + g.members.length, 0),
    total: pending.reduce((s, g) => s + g.total, 0),
  };
  let status: DigestStatus;
  let error: string | undefined;
  if (report.groups.length === 0) status = "nothing-overdue";
  else if (pending.length === 0) status = "already-sent";
  else if (!mailer) status = "not-configured";
  else if (recipients.length === 0) status = "no-recipients";
  else {
    try {
      await mailer.send(recipients, overdueReportEmail(toSend, url));
      status = "sent";
    } catch (e) {
      status = "failed";
      error = describeSendError(e);
      console.error("Overdue report email failed:", error);
    }
  }

  if (pending.length > 0) {
    const outcome =
      status === "sent"
        ? `Emailed to ${recipients.join(", ")}`
        : status === "failed"
          ? `Email failed: ${error}`
          : status === "not-configured"
            ? "Shown here only: Gmail isn't set up yet"
            : "Shown here only: no one is set to receive the report";
    const logStatus = status === "sent" ? "Sent" : status === "failed" ? "Failed" : "Skipped";
    await saveNotifications(
      pending.map((g) =>
        retryOf(existing.get(digestKey(today, g.groupId)), {
          type: "OwnerDigest",
          subject: `${g.groupName}: ${plural(g.members.length, "member")} overdue · ${formatINR(g.total)}`,
          groupId: g.groupId,
          recipient: status === "sent" ? recipients[0] : undefined,
          dedupeKey: digestKey(today, g.groupId),
          status: logStatus,
          detail: `${topMembers(g)}\n${outcome}`,
        }),
      ),
    );
  }

  // ---- Customer reminders: one email per customer per group per day ----
  const dueReminders = reminders.filter((r) => existing.get(reminderKey(today, r.groupId, r.customerId))?.status !== "Sent");
  const counts = { due: reminders.length, sent: 0, failed: 0, alreadySent: reminders.length - dueReminders.length, notConfigured: !mailer };
  if (mailer && dueReminders.length > 0) {
    const results = await mapLimit(dueReminders, 3, async (r) => {
      const content = customerReminderEmail(r);
      try {
        await mailer.send([r.email], content);
        counts.sent++;
        return { r, content, ok: true as const };
      } catch (e) {
        counts.failed++;
        return { r, content, ok: false as const, error: describeSendError(e) };
      }
    });
    await saveNotifications(
      results.map(({ r, content, ok, error: why }) =>
        retryOf(existing.get(reminderKey(today, r.groupId, r.customerId)), {
          type: "CustomerReminder",
          subject: `Reminder to ${r.name}: ${content.subject}`,
          groupId: r.groupId,
          customerId: r.customerId,
          recipient: r.email,
          dedupeKey: reminderKey(today, r.groupId, r.customerId),
          status: ok ? "Sent" : "Failed",
          detail: ok ? `Emailed to ${r.email}` : `Email failed: ${why}`,
          // Successful reminders are routine; only failures should light up the bell.
          read: ok,
        }),
      ),
    );
  }

  return {
    date: today,
    digest: { status, recipients, groups: toSend.groups.length, members: toSend.memberCount, total: toSend.total, error },
    reminders: counts,
  };
}

/** "Send test email": goes to the same people as the daily report. */
export async function sendTestEmail(sentBy: string): Promise<{ to: string[] }> {
  const mailer = getMailer();
  if (!mailer) {
    throw new DomainError("VALIDATION", "Gmail isn't set up yet. Add GMAIL_USER and GMAIL_APP_PASSWORD, then restart the app.");
  }
  const to = digestRecipients(await listUsers(), process.env.OWNER_NOTIFY_EMAIL);
  if (to.length === 0) {
    throw new DomainError("VALIDATION", "No one receives the report yet. Set OWNER_NOTIFY_EMAIL or turn on “Email overdue reports” for a user.");
  }
  const base = { type: "Test" as const, subject: "Test email", recipient: to[0], dedupeKey: `test|${nowISO()}` };
  try {
    await mailer.send(to, testEmail({ sentBy, from: mailer.from, appUrl: appUrl() }));
  } catch (e) {
    const why = describeSendError(e);
    await logNotification({ ...base, status: "Failed", detail: `Email failed: ${why}` });
    throw new DomainError("VALIDATION", why);
  }
  await logNotification({ ...base, status: "Sent", detail: `Sent to ${to.join(", ")} by ${sentBy}`, read: true });
  return { to };
}
