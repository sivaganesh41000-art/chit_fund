import { ChevronRight, LayoutGrid } from "lucide-react";
import Link from "next/link";
import { RowIcon } from "@/app/(app)/more/settings-row";
import { GroupFilter, ReportShell } from "@/components/reports/report-shell";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatINR } from "@/lib/format";
import type { CollectionMonth } from "@/lib/reports/build";
import { getCollectionReport } from "@/lib/services/reports";
import { cn } from "@/lib/utils";
import { reportsGate } from "../owner-only";

export const metadata = { title: "Collection report" };

const href = (id?: string) => (id ? `/reports/collection?group=${id}` : "/reports/collection");

export default async function CollectionReportPage({ searchParams }: { searchParams: Promise<{ group?: string }> }) {
  const gate = await reportsGate();
  if (gate) return gate;
  const { group } = await searchParams;
  const { groups, report } = await getCollectionReport(group);

  if (!report) {
    if (groups.length === 0) return <EmptyState icon={LayoutGrid} title="No groups yet" description="Create a group to see its collection report." />;
    return (
      <div className="space-y-4">
        <p className="px-1 text-sm text-muted">Pick a group to see what each member has paid, month by month.</p>
        <Card className="space-y-1 p-2">
          {groups.map((g) => (
            <Link key={g.id} href={href(g.id)} className="flex items-center gap-3 rounded-2xl px-2 py-2.5 transition hover:bg-fg/[0.04] active:scale-[0.99]">
              <RowIcon icon={LayoutGrid} tint={g.status === "Active" ? "from-indigo-500 to-violet-500" : "from-slate-400 to-slate-500"} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold">{g.name}</span>
                <span className="block text-xs text-muted">{g.status}</span>
              </span>
              <ChevronRight className="h-5 w-5 text-muted" />
            </Link>
          ))}
        </Card>
      </div>
    );
  }

  return (
    <ReportShell
      doc={report.doc}
      icon={LayoutGrid}
      tint="from-indigo-500 via-violet-500 to-fuchsia-500 shadow-violet-500/30"
      filters={<GroupFilter groups={groups} selected={report.groupId} hrefFor={href} showAll={false} />}
    >
      <MonthBars months={report.months} current={report.currentMonth} />
    </ReportShell>
  );
}

/** One bar per chit month: how much of that month's installments has come in. */
function MonthBars({ months, current }: { months: CollectionMonth[]; current: number }) {
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-sm font-bold">Collected per month</h2>
        <span className="flex gap-3 text-[11px] text-muted">
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-paid" />Full</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-overdue" />Short</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-upcoming" />Not due</span>
        </span>
      </div>
      <div className="no-scrollbar flex h-28 items-end gap-1 overflow-x-auto pb-5">
        {months.map((m) => (
          <div
            key={m.monthNo}
            className="relative flex h-full min-w-[14px] flex-1 flex-col justify-end"
            title={`Month ${m.monthNo}: ${formatINR(m.collected)} of ${formatINR(m.expected)} (${m.percent}%)`}
          >
            <div className="absolute inset-0 rounded-md bg-fg/[0.05]" />
            <div
              className={cn(
                "relative rounded-md",
                !m.isDue ? "bg-upcoming/60" : m.percent >= 100 ? "bg-paid" : "bg-overdue",
              )}
              style={{ height: `${Math.max(m.percent, m.collected ? 4 : 0)}%` }}
            />
            <span className={cn("absolute -bottom-5 left-1/2 -translate-x-1/2 text-[10px] tabular", m.monthNo === current ? "font-extrabold text-fg" : "text-muted")}>
              {m.monthNo}
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}
