import { NextResponse } from "next/server";
import { can } from "@/lib/auth/permissions";
import { getSession } from "@/lib/auth/session";
import { listCustomers, listGroups, listMemberships } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { overdueReportEmail } from "@/lib/notify/emails";
import { buildOverdueReport } from "@/lib/notify/overdue";
import { appUrl } from "@/lib/notify/run";

/** Owner only: today's overdue report exactly as the email would look (nothing is sent). */
export async function GET() {
  const me = await getSession();
  if (!me) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!can(me.role, "settings.manage")) return NextResponse.json({ error: "Owner only" }, { status: 403 });

  const [groups, memberships, customers] = await Promise.all([listGroups(), listMemberships(), listCustomers()]);
  const report = buildOverdueReport({ groups, memberships, customers }, todayISO());
  const html =
    report.groups.length > 0
      ? overdueReportEmail(report, appUrl()).html
      : `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:sans-serif;padding:32px;text-align:center"><h1>🎉 Nobody is overdue today</h1><p>No report would be sent.</p></body>`;
  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      // The preview is static HTML: no scripts, no framing by other sites.
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'self'",
    },
  });
}
