import { formatINR, formatPhone } from "@/lib/format";
import { BUSINESS_NAME } from "@/lib/receipt";
import { DAILY_CHECK_TIME } from "@/lib/rules";
import type { OverdueReport } from "./overdue";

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
<body style="margin:0;padding:0;background:#e8f0fb;font-family:${FONT};color:#0f2a5c;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e8f0fb;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">
<tr><td style="background-color:#0f2a5c;background-image:linear-gradient(135deg,#0f2a5c 0%,#2a5bd7 55%,#5f8be6 100%);border-radius:24px 24px 0 0;padding:28px 24px;color:#ffffff;">${header}</td></tr>
<tr><td style="background:#ffffff;border-radius:0 0 24px 24px;padding:8px 20px 24px;">${body}</td></tr>
<tr><td style="padding:16px 8px;text-align:center;font-size:11px;line-height:1.6;color:#5b6b8c;">${footer}</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
}

function button(href: string, label: string) {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;background-color:#0f2a5c;background-image:linear-gradient(135deg,#0f2a5c,#2a5bd7,#5f8be6);color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:14px;">${escapeHtml(label)}</a>`;
}

/** Subject from the brief: "⚠️ Chit Fund Overdue Report — 29 Oct 2026 — 14 members, ₹70,000 pending" */
export function overdueReportSubject(report: OverdueReport) {
  return `⚠️ Chit Fund Overdue Report — ${shortDate(report.date)} — ${plural(report.memberCount, "member")}, ${formatINR(report.total)} pending`;
}

/** The owner's daily summary: one clear table per chit group (customer, ticket, how late, amount) with a total row. */
export function overdueReportEmail(report: OverdueReport, appUrl?: string): EmailContent {
  const subject = overdueReportSubject(report);
  const th = "padding:10px 8px;font-size:11px;font-weight:700;color:#ffffff;background:#0f2a5c;letter-spacing:.03em;text-align:";
  const sections = report.groups
    .map((g) => {
      const rows = g.members
        .map((m, i) => {
          const td = `padding:11px 8px;border-bottom:1px solid #e3e9f6;font-size:13px;vertical-align:middle;background:${i % 2 ? "#f5f8fe" : "#ffffff"};`;
          return `<tr>
<td style="${td}"><div style="font-weight:700;color:#0f2a5c;font-size:14px;">${escapeHtml(m.name)}</div>${
            m.phone ? `<a href="tel:+91${escapeHtml(m.phone)}" style="color:#5b6b8c;text-decoration:none;font-size:12px;">${escapeHtml(formatPhone(m.phone))}</a>` : ""
          }</td>
<td style="${td}text-align:center;font-weight:700;color:#0f2a5c;">#${m.ticketNo}</td>
<td style="${td}text-align:center;color:#0f2a5c;"><b>${plural(m.daysOverdue, "day")}</b><div style="font-size:11px;color:#5b6b8c;">${plural(m.monthsOverdue, "month")}</div></td>
<td style="${td}text-align:right;font-weight:800;color:#d6402c;font-size:14px;white-space:nowrap;">${formatINR(m.amount)}</td>
</tr>`;
        })
        .join("");
      const link = appUrl
        ? `<div style="margin-top:10px;"><a href="${escapeHtml(`${appUrl}/groups/${g.groupId}`)}" style="color:#2a5bd7;font-weight:700;font-size:13px;text-decoration:none;">Open ${escapeHtml(g.groupName)} →</a></div>`
        : "";
      return `<div style="margin-top:26px;">
<div style="font-size:16px;font-weight:800;color:#0f2a5c;margin-bottom:8px;">${escapeHtml(g.groupName)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #d4def0;border-radius:12px;overflow:hidden;">
<tr><th align="left" style="${th}left;">Customer</th><th style="${th}center;">Ticket</th><th style="${th}center;">Overdue by</th><th style="${th}right;">Amount</th></tr>
${rows}
<tr><td colspan="3" style="padding:12px 8px;font-size:13px;font-weight:800;color:#0f2a5c;background:#e8f0fb;">Total · ${plural(g.members.length, "member")}</td><td style="padding:12px 8px;text-align:right;font-size:14px;font-weight:800;color:#d6402c;background:#e8f0fb;white-space:nowrap;">${formatINR(g.total)}</td></tr>
</table>${link}
</div>`;
    })
    .join("");

  const header = `<div style="font-size:13px;font-weight:600;opacity:.85;">${escapeHtml(BUSINESS_NAME)} · Overdue report · ${shortDate(report.date)}</div>
<div style="font-size:30px;font-weight:800;line-height:1.2;margin-top:8px;">${formatINR(report.total)} pending</div>
<div style="font-size:14px;opacity:.9;margin-top:4px;">${plural(report.memberCount, "member")} across ${plural(report.groups.length, "group")} have not paid on time</div>`;

  const body = `${sections}${appUrl ? `<div style="text-align:center;margin-top:28px;">${button(appUrl, "Open ChitFund")}</div>` : ""}`;
  const footer = `Sent automatically every day at ${DAILY_CHECK_TIME} by ${escapeHtml(BUSINESS_NAME)}.<br>Members show here once their grace period is over. Change who receives this under More → Users.`;

  const text = [
    subject,
    "",
    ...report.groups.flatMap((g) => [
      `${g.groupName} — ${plural(g.members.length, "member")}, ${formatINR(g.total)}`,
      ...g.members.map(
        (m) =>
          `  ${m.name} has not paid ${formatINR(m.amount)} — Ticket #${m.ticketNo}, ${plural(m.monthsOverdue, "month")} overdue (${plural(m.daysOverdue, "day")} late), phone ${formatPhone(m.phone)}.`,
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

/** "Send test email" in More → Notifications & email. */
export function testEmail({ sentBy, from, appUrl }: { sentBy: string; from: string; appUrl?: string }): EmailContent {
  const subject = `✅ ${BUSINESS_NAME} test email`;
  const header = `<div style="font-size:13px;font-weight:600;opacity:.85;">${escapeHtml(BUSINESS_NAME)}</div>
<div style="font-size:28px;font-weight:800;line-height:1.2;margin-top:8px;">Gmail is working 🎉</div>`;
  const body = `<p style="font-size:14px;line-height:1.6;color:#3d3955;margin:20px 0 0;">${escapeHtml(sentBy)} sent this test from ${escapeHtml(BUSINESS_NAME)}.
The daily overdue report will arrive from <b>${escapeHtml(from)}</b> at ${DAILY_CHECK_TIME}.</p>
<p style="font-size:13px;line-height:1.6;color:#6f6a8a;margin:12px 0 0;">Tip: if this landed in Spam, mark it "Not spam" so the daily reports reach your inbox.</p>
${appUrl ? `<div style="text-align:center;margin-top:24px;">${button(appUrl, "Open ChitFund")}</div>` : ""}`;
  return {
    subject,
    html: layout({ preheader: "Gmail is set up correctly.", header, body, footer: `${escapeHtml(BUSINESS_NAME)} · test email` }),
    text: `${sentBy} sent this test from ${BUSINESS_NAME}. The daily overdue report will arrive from ${from} at ${DAILY_CHECK_TIME}.`,
  };
}

/** The 6-digit code the owner must give before a password is changed. */
export function passwordOtpEmail({ code, who, minutes }: { code: string; who: string; minutes: number }): EmailContent {
  const header = `<div style="font-size:13px;font-weight:600;opacity:.85;">${escapeHtml(BUSINESS_NAME)}</div>
<div style="font-size:26px;font-weight:800;line-height:1.2;margin-top:8px;">Password change code</div>`;
  const body = `<p style="font-size:14px;line-height:1.6;color:#3d3955;margin:20px 0 0;"><b>${escapeHtml(who)}</b> is changing their password. Give them this code only if you know about it.</p>
<div style="text-align:center;font-size:36px;font-weight:800;letter-spacing:10px;color:#0f2a5c;background:#e8f0fb;border-radius:12px;padding:18px 0;margin:20px 0 0;">${escapeHtml(code)}</div>
<p style="font-size:13px;line-height:1.6;color:#6f6a8a;margin:14px 0 0;">The code works for ${minutes} minutes. If nobody should be changing a password, ignore this email.</p>`;
  return {
    subject: `${code} is the ${BUSINESS_NAME} password change code`,
    html: layout({ preheader: `Code: ${code}`, header, body, footer: `${escapeHtml(BUSINESS_NAME)} · security code` }),
    text: `${who} is changing their password. Code: ${code} (valid ${minutes} minutes). If nobody should be changing a password, ignore this email.`,
  };
}
