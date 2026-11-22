import { ChevronLeft, ChevronRight, FileBarChart } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, SectionHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { todayISO } from "@/lib/dates";
import { formatINR, formatINRCompact, formatMonthYear } from "@/lib/format";
import { shiftMonth } from "@/lib/reports/build";
import { getMonthDashboard } from "@/lib/services/month";
import { cn } from "@/lib/utils";
import { reportsGate } from "../reports/owner-only";

export const metadata = { title: "Month collection" };

const MODE_COLOUR: Record<string, string> = { Cash: "bg-emerald-500", UPI: "bg-indigo-500", Bank: "bg-sky-500" };

export default async function MonthPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const gate = await reportsGate();
  if (gate) return gate;

  const today = todayISO();
  const thisMonth = today.slice(0, 7);
  const { month: raw } = await searchParams;
  const month = raw && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) && raw <= thisMonth ? raw : thisMonth;
  const data = await getMonthDashboard(month, today);
  const label = formatMonthYear(`${month}-01`);
  const prev = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  const todayNo = month === thisMonth ? Number(today.slice(8, 10)) : 0;

  const best = Math.max(...data.daily, 1);
  const modeTotal = data.byMode.reduce((s, m) => s + m.amount, 0);
  const toGo = Math.max(data.due - data.paid, 0);

  return (
    <div className="space-y-6">
      <Card className="flex items-center gap-2 p-1.5">
        <MonthArrow month={prev} disabled={prev < data.earliest} label="Previous month" icon={ChevronLeft} />
        <p className="font-display flex-1 text-center text-lg font-bold">{label}</p>
        <MonthArrow month={next} disabled={next > thisMonth} label="Next month" icon={ChevronRight} />
      </Card>

      {/* Overall collection */}
      <section className="rounded-[1.75rem] bg-brand p-5 text-white shadow-soft">
        <p className="text-sm font-semibold text-white/75">{month === thisMonth ? "Collected so far this month" : "Collected in the month"}</p>
        <p className="font-display tabular mt-1 text-[44px] font-bold leading-none">{formatINR(data.received)}</p>
        <p className="mt-2 text-sm text-white/75">
          from {data.paymentCount} {data.paymentCount === 1 ? "payment" : "payments"} across {data.groups.length}{" "}
          {data.groups.length === 1 ? "group" : "groups"}
        </p>

        {data.due > 0 && (
          <>
            <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-[var(--panel-track)]">
              <div className="h-full rounded-full bg-[var(--panel-fill)]" style={{ width: `${data.percent}%` }} />
            </div>
            <div className="mt-2.5 flex items-center justify-between text-sm font-semibold">
              <span>{data.percent}% of this month&apos;s installments paid</span>
              <span className="tabular text-white/75">{formatINR(data.due)} due</span>
            </div>
            <p className="tabular mt-3 rounded-xl bg-white/12 px-3.5 py-2.5 text-center text-sm font-semibold">
              {toGo > 0 ? `${formatINR(toGo)} still to collect` : "Every installment is paid"}
            </p>
          </>
        )}
      </section>

      {data.received === 0 && data.groups.length === 0 ? (
        <Card>
          <EmptyState icon={FileBarChart} title="Nothing collected this month" description="Payments you record will show up here." />
        </Card>
      ) : (
        <>
          {/* Day by day */}
          <section>
            <SectionHeader title="Day by day" />
            <Card className="p-4">
              <div className="flex h-32 items-end gap-[3px]" role="img" aria-label="Money received on each day of the month">
                {data.daily.map((amount, i) => (
                  <div key={i} className="flex h-full flex-1 items-end" title={`${i + 1}: ${formatINR(amount)}`}>
                    <div
                      className={cn("w-full rounded-t-md", i + 1 === todayNo ? "bg-brand" : "bg-brand-2/40")}
                      style={{ height: amount > 0 ? `${Math.max((amount / best) * 100, 4)}%` : "2px", opacity: amount > 0 ? 1 : 0.35 }}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-2 flex justify-between text-[11px] font-semibold text-muted">
                <span>1</span>
                <span>{Math.ceil(data.daily.length / 2)}</span>
                <span>{data.daily.length}</span>
              </div>
              <p className="tabular mt-3 text-xs text-muted">
                Best day: <span className="font-bold text-fg">{formatINR(best === 1 ? 0 : best)}</span>
              </p>
            </Card>
          </section>

          {/* Every group */}
          <section>
            <SectionHeader title="Every group" />
            <div className="space-y-2">
              {data.groups.map((g) => (
                <Link
                  key={g.id}
                  href={`/groups/${g.id}`}
                  className="block rounded-2xl bg-elev p-4 shadow-soft transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="truncate text-sm font-bold">{g.name}</p>
                    <p className="font-display tabular shrink-0 text-lg font-bold">{formatINR(g.received)}</p>
                  </div>
                  {g.due > 0 ? (
                    <>
                      <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-fg/10">
                        <div
                          className={cn("h-full rounded-full", g.percent >= 80 ? "bg-paid" : g.percent >= 50 ? "bg-partial" : "bg-overdue")}
                          style={{ width: `${g.percent}%` }}
                        />
                      </div>
                      <p className="tabular mt-1.5 flex justify-between text-xs text-muted">
                        <span>{g.percent}% paid</span>
                        <span>
                          {formatINRCompact(g.paid)} of {formatINRCompact(g.due)}
                        </span>
                      </p>
                    </>
                  ) : (
                    <p className="mt-1 text-xs text-muted">No installment due this month · {g.payments} late {g.payments === 1 ? "payment" : "payments"}</p>
                  )}
                </Link>
              ))}
            </div>
          </section>

          {/* How it was paid */}
          {modeTotal > 0 && (
            <section>
              <SectionHeader title="How it was paid" />
              <Card className="p-4">
                <div className="flex h-3 overflow-hidden rounded-full bg-fg/[0.06]">
                  {data.byMode.map((m) => (
                    <div key={m.mode} className={MODE_COLOUR[m.mode] ?? "bg-slate-400"} style={{ width: `${(m.amount / modeTotal) * 100}%` }} />
                  ))}
                </div>
                <ul className="mt-3 grid grid-cols-3 gap-2">
                  {data.byMode.map((m) => (
                    <li key={m.mode} className="min-w-0">
                      <span className="flex items-center gap-1.5 text-xs text-muted">
                        <span className={cn("h-2 w-2 rounded-full", MODE_COLOUR[m.mode] ?? "bg-slate-400")} />
                        {m.mode} · {m.count}
                      </span>
                      <span className="tabular block truncate text-sm font-bold">{formatINR(m.amount)}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          )}
        </>
      )}

      <Link href={`/reports/monthly?month=${month}`} className={cn(buttonVariants({ variant: "glass", size: "lg" }), "w-full")}>
        <FileBarChart className="h-5 w-5" /> Open the full report (Excel / PDF)
      </Link>
    </div>
  );
}

function MonthArrow({ month, disabled, label, icon: Icon }: { month: string; disabled: boolean; label: string; icon: typeof ChevronLeft }) {
  const className = cn(buttonVariants({ variant: "ghost", size: "icon" }), "rounded-xl", disabled && "pointer-events-none opacity-30");
  return disabled ? (
    <span className={className} aria-hidden>
      <Icon className="h-5 w-5" />
    </span>
  ) : (
    <Link href={`/month?month=${month}`} replace scroll={false} aria-label={`${label} (${formatMonthYear(`${month}-01`)})`} className={className}>
      <Icon className="h-5 w-5" />
    </Link>
  );
}
