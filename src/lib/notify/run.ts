import "server-only";
import {
  DomainError,
  findNotificationsByKeys,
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
import { overdueReportEmail, testEmail } from "./emails";
import { describeSendError, getMailer } from "./mailer";
import { buildOverdueReport, digestRecipients, type OverdueGroup } from "./overdue";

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
}

const digestKey = (date: string, groupId: string) => `digest|${date}|${groupId}`;
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** "Ravi Kumar ₹10,000, Suresh Pandian ₹5,000 +2 more" */
function topMembers(g: OverdueGroup) {
  const names = g.members.slice(0, 3).map((m) => `${m.name} ${formatINR(m.amount)}`);
  const more = g.members.length - names.length;
  return `${names.join(", ")}${more > 0 ? ` +${more} more` : ""}`;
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
 * times a day: each group's report is sent at most once per day, and every attempt is logged in NotificationLog, which also feeds the in-app bell.
 */
export async function runOverdueCheck(today = todayISO()): Promise<RunResult> {
  const [groups, memberships, customers, users] = await Promise.all([
    listGroups(),
    listMemberships(),
    listCustomers(),
    listUsers(),
  ]);
  const data = { groups, memberships, customers };
  const report = buildOverdueReport(data, today);
  const recipients = digestRecipients(users, process.env.OWNER_NOTIFY_EMAIL);
  const mailer = getMailer();
  const url = appUrl();

  const existing = await findNotificationsByKeys(report.groups.map((g) => digestKey(today, g.groupId)));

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

  return {
    date: today,
    digest: { status, recipients, groups: toSend.groups.length, members: toSend.memberCount, total: toSend.total, error },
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
