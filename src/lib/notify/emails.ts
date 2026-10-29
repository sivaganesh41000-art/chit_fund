import { formatDate, formatINR, formatPhone } from "@/lib/format";
import { BUSINESS_NAME } from "@/lib/receipt";
import { DAILY_CHECK_TIME } from "@/lib/rules";
import type { CustomerReminder, OverdueReport } from "./overdue";

/**
 * Email bodies (pure, tested). Email clients ignore <style> blocks and most modern CSS,
 * so everything is tables with inline styles; the gradient has a solid colour fallback.
 */

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** "29 Oct 2026" */
export function shortDate(iso: string) {
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const FONT = "'Plus Jakarta Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function layout({ preheader, header, body, footer }: { preheader: string; header: string; body: string; footer: string }) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(BUSINESS_NAME)}</title></head>
<body style="margin:0;padding:0;background:#f3f1fa;font-family:${FONT};color:#1d1a2e;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f1fa;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">
<tr><td style="background-color:#6d28d9;background-image:linear-gradient(135deg,#4f46e5 0%,#7c3aed 55%,#db2777 100%);border-radius:24px 24px 0 0;padding:28px 24px;color:#ffffff;">${header}</td></tr>
<tr><td style="background:#ffffff;border-radius:0 0 24px 24px;padding:8px 20px 24px;">${body}</td></tr>
<tr><td style="padding:16px 8px;text-align:center;font-size:11px;line-height:1.6;color:#8a86a3;">${footer}</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
}

function button(href: string, label: string) {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;background-color:#6d28d9;background-image:linear-gradient(135deg,#4f46e5,#7c3aed,#db2777);color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:14px;">${escapeHtml(label)}</a>`;
}

/** Subject from the brief: "⚠️ Chit Fund Overdue Report — 29 Oct 2026 — 14 members, ₹70,000 pending" */
export function overdueReportSubject(report: OverdueReport) {
  return `⚠️ Chit Fund Overdue Report — ${shortDate(report.date)} — ${plural(report.memberCount, "member")}, ${formatINR(report.total)} pending`;
}

/** The owner's daily summary: one table per group, biggest amounts first. */
export function overdueReportEmail(report: OverdueReport, appUrl?: string): EmailContent {
  const subject = overdueReportSubject(report);
  const th = "padding:8px 6px;font-size:11px;font-weight:700;color:#6f6a8a;text-transform:uppercase;letter-spacing:.04em;";
  const td = "padding:10px 6px;border-bottom:1px solid #eeecf6;font-size:13px;vertical-align:top;";

  const sections = report.groups
    .map((g) => {
      const rows = g.members
        .map(
          (m) => `<tr>
<td style="${td}"><div style="font-weight:700;color:#1d1a2e;">${escapeHtml(m.name)}</div>${
            m.phone ? `<a href="tel:+91${escapeHtml(m.phone)}" style="color:#6f6a8a;text-decoration:none;font-size:12px;">${escapeHtml(formatPhone(m.phone))}</a>` : ""
          }</td>
<td style="${td}text-align:center;font-weight:700;">#${m.ticketNo}</td>
<td style="${td}text-align:center;">${m.monthsOverdue}<div style="font-size:11px;color:#8a86a3;">${plural(m.daysOverdue, "day")}</div></td>
<td style="${td}text-align:right;font-weight:800;color:#dc2626;white-space:nowrap;">${formatINR(m.amount)}</td>
</tr>`,
        )
        .join("");
      const link = appUrl
        ? `<div style="margin-top:10px;"><a href="${escapeHtml(`${appUrl}/groups/${g.groupId}`)}" style="color:#6d28d9;font-weight:700;font-size:13px;text-decoration:none;">Open ${escapeHtml(g.groupName)} →</a></div>`
        : "";
      return `<div style="margin-top:24px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="font-size:16px;font-weight:800;color:#1d1a2e;">${escapeHtml(g.groupName)}</td>
<td style="text-align:right;white-space:nowrap;"><span style="display:inline-block;background:#fee2e2;color:#b91c1c;font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;">${plural(g.members.length, "member")} · ${formatINR(g.total)}</span></td>
</tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-top:8px;">
<tr style="background:#f7f6fc;"><th align="left" style="${th}border-radius:10px 0 0 10px;">Customer</th><th style="${th}">Ticket</th><th style="${th}">Months</th><th align="right" style="${th}border-radius:0 10px 10px 0;">Overdue</th></tr>
${rows}
</table>${link}
</div>`;
    })
    .join("");

  const header = `<div style="font-size:13px;font-weight:600;opacity:.85;">${escapeHtml(BUSINESS_NAME)} · Overdue report · ${shortDate(report.date)}</div>
<div style="font-size:30px;font-weight:800;line-height:1.2;margin-top:8px;">${formatINR(report.total)} pending</div>
<div style="font-size:14px;opacity:.9;margin-top:4px;">${plural(report.memberCount, "member")} across ${plural(report.groups.length, "group")} have not paid on time</div>`;

  const body = `${sections}${appUrl ? `<div style="text-align:center;margin-top:28px;">${button(appUrl, "Open ChitFund Pro")}</div>` : ""}`;
  const footer = `Sent automatically every day at ${DAILY_CHECK_TIME} by ${escapeHtml(BUSINESS_NAME)}.<br>Members show here once their grace period is over. Change who receives this under More → Users.`;

  const text = [
    subject,
    "",
    ...report.groups.flatMap((g) => [
      `${g.groupName} — ${plural(g.members.length, "member")}, ${formatINR(g.total)}`,
      ...g.members.map(
        (m) => `  #${m.ticketNo} ${m.name} (${formatPhone(m.phone)}) — ${plural(m.monthsOverdue, "month")}, ${formatINR(m.amount)}`,
      ),
      "",
    ]),
    appUrl ? `Open the app: ${appUrl}` : "",
  ].join("\n");

  return {
    subject,
    html: layout({ preheader: `${plural(report.memberCount, "member")} overdue, ${formatINR(report.total)} pending`, header, body, footer }),
    text,
  };
}

const REMINDER_COPY = {
  before: (r: CustomerReminder) => ({
    subject: `Reminder: ${formatINR(r.amount)} due on ${shortDate(r.dueDate)} — ${r.groupName}`,
    headline: `${formatINR(r.amount)} due on ${shortDate(r.dueDate)}`,
    line: `This is a friendly reminder that your Month ${r.monthNo} installment for ${r.groupName} is due on ${formatDate(r.dueDate)}.`,
  }),
  due: (r: CustomerReminder) => ({
    subject: `Payment due today: ${formatINR(r.amount)} — ${r.groupName}`,
    headline: `${formatINR(r.amount)} due today`,
    line: `Your Month ${r.monthNo} installment for ${r.groupName} is due today (${formatDate(r.dueDate)}).`,
  }),
  overdue: (r: CustomerReminder) => ({
    subject: `Overdue: ${formatINR(r.amount)} pending — ${r.groupName}`,
    headline: `${formatINR(r.amount)} overdue`,
    line: `Your installment for ${r.groupName} has been pending since ${formatDate(r.dueDate)}. Please pay at the earliest.`,
  }),
};

/** A short, polite reminder to one customer about one group. */
export function customerReminderEmail(r: CustomerReminder): EmailContent {
  const copy = REMINDER_COPY[r.kind](r);
  const firstName = r.name.split(" ")[0] ?? r.name;
  const row = (label: string, value: string) =>
    `<tr><td style="padding:8px 0;color:#6f6a8a;font-size:13px;border-bottom:1px solid #eeecf6;">${label}</td><td style="padding:8px 0;text-align:right;font-weight:700;font-size:13px;border-bottom:1px solid #eeecf6;">${value}</td></tr>`;
  const header = `<div style="font-size:13px;font-weight:600;opacity:.85;">${escapeHtml(BUSINESS_NAME)} · Payment reminder</div>
<div style="font-size:28px;font-weight:800;line-height:1.2;margin-top:8px;">${escapeHtml(copy.headline)}</div>`;
  const body = `<p style="font-size:15px;margin:20px 0 6px;">Hi ${escapeHtml(firstName)},</p>
<p style="font-size:14px;line-height:1.6;color:#3d3955;margin:0 0 16px;">${escapeHtml(copy.line)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
${row("Group", escapeHtml(r.groupName))}
${row("Ticket", `#${r.ticketNo}`)}
${row(r.kind === "overdue" ? "Pending since" : "Due date", formatDate(r.dueDate))}
${row("Amount", `<span style="color:${r.kind === "overdue" ? "#dc2626" : "#1d1a2e"};">${formatINR(r.amount)}</span>`)}
</table>
<p style="font-size:13px;line-height:1.6;color:#6f6a8a;margin:18px 0 0;">If you have already paid, please ignore this email. Thank you!</p>`;
  const footer = `${escapeHtml(BUSINESS_NAME)} · You get this because you are a member of ${escapeHtml(r.groupName)}.`;
  const text = [
    `Hi ${firstName},`,
    "",
    copy.line,
    "",
    `Group: ${r.groupName}`,
    `Ticket: #${r.ticketNo}`,
    `${r.kind === "overdue" ? "Pending since" : "Due date"}: ${formatDate(r.dueDate)}`,
    `Amount: ${formatINR(r.amount)}`,
    "",
    "If you have already paid, please ignore this email. Thank you!",
    `— ${BUSINESS_NAME}`,
  ].join("\n");
  return { subject: copy.subject, html: layout({ preheader: copy.line, header, body, footer }), text };
}

/** "Send test email" in More → Notifications & email. */
export function testEmail({ sentBy, from, appUrl }: { sentBy: string; from: string; appUrl?: string }): EmailContent {
  const subject = `✅ ${BUSINESS_NAME} test email`;
  const header = `<div style="font-size:13px;font-weight:600;opacity:.85;">${escapeHtml(BUSINESS_NAME)}</div>
<div style="font-size:28px;font-weight:800;line-height:1.2;margin-top:8px;">Gmail is working 🎉</div>`;
  const body = `<p style="font-size:14px;line-height:1.6;color:#3d3955;margin:20px 0 0;">${escapeHtml(sentBy)} sent this test from ${escapeHtml(BUSINESS_NAME)}.
The daily overdue report will arrive from <b>${escapeHtml(from)}</b> at ${DAILY_CHECK_TIME}.</p>
<p style="font-size:13px;line-height:1.6;color:#6f6a8a;margin:12px 0 0;">Tip: if this landed in Spam, mark it "Not spam" so the daily reports reach your inbox.</p>
${appUrl ? `<div style="text-align:center;margin-top:24px;">${button(appUrl, "Open ChitFund Pro")}</div>` : ""}`;
  return {
    subject,
    html: layout({ preheader: "Gmail is set up correctly.", header, body, footer: `${escapeHtml(BUSINESS_NAME)} · test email` }),
    text: `${sentBy} sent this test from ${BUSINESS_NAME}. The daily overdue report will arrive from ${from} at ${DAILY_CHECK_TIME}.`,
  };
}
