import { CalendarRange, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { ReportShell } from "@/components/reports/report-shell";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { todayISO } from "@/lib/dates";
import { formatINR, formatMonthYear } from "@/lib/format";
import { shiftMonth, type MonthlySummary } from "@/lib/reports/build";
import { getMonthlySummary } from "@/lib/services/reports";
import { cn } from "@/lib/utils";
import { reportsGate } from "../owner-only";

export const metadata = { title: "Monthly summary" };

const MODE_COLOUR: Record<string, string> = { Cash: "bg-emerald-500", UPI: "bg-violet-500", Bank: "bg-sky-500" };

export default async function MonthlySummaryPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const gate = await reportsGate();
  if (gate) return gate;
  const { month: raw } = await searchParams;
  const thisMonth = todayISO().slice(0, 7);
  const month = raw && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) && raw <= thisMonth ? raw : thisMonth;
  const { earliest, summary } = await getMonthlySummary(month);
  const prev = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);

  return (
    <ReportShell
      doc={summary.doc}
      icon={CalendarRange}
      tint="from-sky-500 via-indigo-500 to-violet-500 shadow-indigo-500/30"
      filters={
        <Card className="flex items-center gap-2 p-1.5">
          <MonthLink month={prev} disabled={prev < earliest} label="Previous month" icon={ChevronLeft} />
          <p className="flex-1 text-center text-base font-extrabold tracking-tight">{summary.label}</p>
          <MonthLink month={next} disabled={next > thisMonth} label="Next month" icon={ChevronRight} />
        </Card>
      }
    >
      <ModeSplit summary={summary} />
    </ReportShell>
  );
}

function MonthLink({ month, disabled, label, icon: Icon }: { month: string; disabled: boolean; label: string; icon: typeof ChevronLeft }) {
  const className = cn(buttonVariants({ variant: "ghost", size: "icon" }), "rounded-xl", disabled && "pointer-events-none opacity-30");
  return disabled ? (
    <span className={className} aria-hidden>
      <Icon className="h-5 w-5" />
    </span>
  ) : (
    <Link href={`/reports/monthly?month=${month}`} replace scroll={false} aria-label={`${label} (${formatMonthYear(`${month}-01`)})`} className={className}>
      <Icon className="h-5 w-5" />
    </Link>
  );
}

/** Cash / UPI / Bank as one stacked bar. */
function ModeSplit({ summary }: { summary: MonthlySummary }) {
  const total = summary.byMode.reduce((s, m) => s + m.amount, 0);
  if (!total) return null;
  return (
    <Card className="p-4">
      <h2 className="mb-3 text-sm font-bold">How it was paid</h2>
      <div className="flex h-3 overflow-hidden rounded-full bg-fg/[0.06]">
        {summary.byMode.map((m) => (
          <div key={m.mode} className={MODE_COLOUR[m.mode] ?? "bg-slate-400"} style={{ width: `${(m.amount / total) * 100}%` }} />
        ))}
      </div>
      <ul className="mt-3 grid grid-cols-3 gap-2">
        {summary.byMode.map((m) => (
          <li key={m.mode} className="min-w-0">
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <span className={cn("h-2 w-2 rounded-full", MODE_COLOUR[m.mode] ?? "bg-slate-400")} />
              {m.mode} · {m.count}
            </span>
            <span className="tabular block truncate text-sm font-extrabold">{formatINR(m.amount)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
