"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Eye,
  Loader2,
  Mail,
  MailCheck,
  Play,
  Send,
  TriangleAlert,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, SectionHeader } from "@/components/ui/card";
import { formatINR } from "@/lib/format";
import type { RunResult } from "@/lib/notify/run";
import { DAILY_CHECK_TIME } from "@/lib/rules";
import type { NotificationOverview } from "@/lib/services/notifications";
import { cn } from "@/lib/utils";
import { runOverdueCheckAction, sendTestEmailAction } from "./actions";

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** Plain-language summary of a run, for the result card under "Run check now". */
function describeRun({ digest }: RunResult) {
  const report = {
    sent: `Report emailed to ${digest.recipients.join(", ")}: ${plural(digest.members, "member")}, ${formatINR(digest.total)} in ${plural(digest.groups, "group")}.`,
    "already-sent": "Today's report was already sent. Nothing new to send.",
    "nothing-overdue": "Nobody is overdue today, so no report was needed.",
    "not-configured": `Gmail isn't set up, so ${plural(digest.groups, "overdue alert")} went to the bell only.`,
    "no-recipients": `No one is set to receive the report, so ${plural(digest.groups, "alert")} went to the bell only.`,
    failed: `The report email failed: ${digest.error}`,
  }[digest.status];
  return { report, ok: digest.status !== "failed" };
}

export function NotificationSettingsScreen({ overview }: { overview: NotificationOverview }) {
  const { gmail, today } = overview;
  const [testing, startTest] = useTransition();
  const [running, startRun] = useTransition();
  const [run, setRun] = useState<RunResult | null>(null);

  const sendTest = () =>
    startTest(async () => {
      const result = await sendTestEmailAction();
      if (result?.ok) toast.success(result.message);
      else if (result) toast.error(result.error);
    });

  const runNow = () =>
    startRun(async () => {
      const result = await runOverdueCheckAction();
      if (result.ok) setRun(result.result);
      else toast.error(result.error);
    });

  const summary = run && describeRun(run);

  return (
    <div className="space-y-6">
      {/* ---------- Gmail ---------- */}
      <section>
        <SectionHeader title="Email (Gmail)" />
        {gmail.configured ? (
          <Card className="p-4">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-paid-bg text-paid">
                <MailCheck className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">Gmail is set up</p>
                <p className="truncate text-xs text-muted">Sending from {gmail.from}</p>
              </div>
            </div>
            <Button variant="glass" size="lg" className="mt-4 w-full" onClick={sendTest} disabled={testing || overview.recipientCount === 0}>
              {testing ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
              Send test email
            </Button>
          </Card>
        ) : (
          <Card className="border border-partial/30 p-4">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-partial-bg text-partial">
                <TriangleAlert className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">Gmail isn&apos;t set up yet</p>
                <p className="text-xs text-muted">Alerts still appear under the bell; emails start once this is done.</p>
              </div>
            </div>
            <ol className="mt-4 space-y-2 text-xs text-muted">
              {[
                <>Turn on 2-Step Verification for the Gmail account that will send the emails.</>,
                <>
                  Create an App Password at{" "}
                  <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer" className="font-bold text-brand-2">
                    myaccount.google.com/apppasswords
                  </a>{" "}
                  (name it &ldquo;ChitFund&rdquo;).
                </>,
                <>
                  Put <code className="font-bold text-fg">GMAIL_USER</code>, <code className="font-bold text-fg">GMAIL_APP_PASSWORD</code> and{" "}
                  <code className="font-bold text-fg">OWNER_NOTIFY_EMAIL</code> in <code className="font-bold text-fg">.env.local</code> (or Vercel&apos;s
                  Environment Variables), then restart.
                </>,
              ].map((step, i) => (
                <li key={i} className="flex gap-2.5">
                  <span className="tabular grid h-5 w-5 shrink-0 place-items-center rounded-full bg-fg/[0.08] text-[10px] font-bold text-fg">{i + 1}</span>
                  <span className="pt-0.5">{step}</span>
                </li>
              ))}
            </ol>
          </Card>
        )}
      </section>

      {/* ---------- Daily report ---------- */}
      <section>
        <SectionHeader title="Daily overdue report" />
        <Card className="space-y-4 p-4">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-rose-500 to-orange-500 text-white shadow-md">
              <CalendarClock className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold">Every day at {DAILY_CHECK_TIME}</p>
              <p className="text-xs text-muted">
                {overview.cronReady ? "Runs automatically once deployed on Vercel" : "Set CRON_SECRET to switch on the automatic daily run"}
              </p>
            </div>
          </div>

          <div className={cn("rounded-2xl px-3 py-2.5 text-sm", today.members > 0 ? "bg-overdue-bg" : "bg-paid-bg")}>
            {today.members > 0 ? (
              <p>
                <b className="tabular text-overdue">{formatINR(today.total)}</b> overdue today ·{" "}
                <span className="text-muted">
                  {plural(today.members, "member")} in {plural(today.groups, "group")}
                </span>
              </p>
            ) : (
              <p className="font-semibold text-paid">Nobody is overdue today 🎉</p>
            )}
          </div>

          <div>
            <p className="mb-1.5 flex items-center justify-between px-1 text-xs font-bold text-muted">
              <span>Sent to</span>
              <Link href="/more/users" className="flex items-center gap-1 text-brand-2">
                <UsersRound className="h-3.5 w-3.5" /> Change in Users
              </Link>
            </p>
            {overview.recipients.length === 0 ? (
              <p className="rounded-2xl bg-fg/[0.04] px-3 py-2.5 text-xs text-muted">
                No one yet. Set OWNER_NOTIFY_EMAIL, or turn on &ldquo;Email overdue reports&rdquo; for a user.
              </p>
            ) : (
              <ul className="divide-y divide-line rounded-2xl border border-line">
                {overview.recipients.map((r) => (
                  <li key={`${r.who}-${r.email}`} className="flex items-center gap-3 px-3 py-2.5">
                    <Mail className={cn("h-4 w-4 shrink-0", r.included ? "text-paid" : "text-muted")} />
                    <div className="min-w-0 flex-1">
                      <p className={cn("truncate text-sm font-semibold", !r.included && "text-muted line-through")}>{r.email}</p>
                      <p className="truncate text-[11px] text-muted">
                        {r.who}
                        {r.note && ` · ${r.note}`}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <a href="/api/notifications/preview" target="_blank" rel="noopener" className={buttonVariants({ variant: "glass", size: "lg" })}>
              <Eye className="h-5 w-5" /> Preview
            </a>
            <Button size="lg" onClick={runNow} disabled={running}>
              {running ? <Loader2 className="h-5 w-5 animate-spin" /> : <Play className="h-5 w-5" />}
              Run now
            </Button>
          </div>
          <p className="-mt-2 px-1 text-[11px] text-muted">Running again never sends the same group twice in a day.</p>

          <AnimatePresence>
            {summary && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className={cn("overflow-hidden rounded-2xl text-sm", summary.ok ? "bg-paid-bg" : "bg-overdue-bg")}
                role="status"
              >
                <div className="flex gap-2.5 px-3 py-3">
                  {summary.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-paid" /> : <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-overdue" />}
                  <div className="space-y-1">
                    <p className="font-semibold">{summary.report}</p>
                    <Link href="/notifications" className="inline-flex items-center gap-1 text-xs font-bold text-brand-2">
                      Open notifications <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </Card>
      </section>

    </div>
  );
}

