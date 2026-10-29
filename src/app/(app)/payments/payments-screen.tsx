"use client";

import { Banknote, ChevronRight, HandCoins, Landmark, Loader2, Receipt, Search, Smartphone, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { RecordPaymentSheet } from "@/components/features/record-payment-sheet";
import { useCustomerSearch } from "@/components/features/use-customer-search";
import { UserAvatar } from "@/components/features/user-avatar";
import { Button } from "@/components/ui/button";
import { Card, SectionHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { inputClass } from "@/components/ui/input";
import type { PaymentTarget } from "@/lib/collect";
import { formatDate, formatINR, formatINRCompact, formatPhone } from "@/lib/format";
import type { PaymentMode } from "@/lib/rules";
import type { PaymentsOverview } from "@/lib/services/payments";
import type { SearchPage, SearchResult } from "@/lib/services/search";
import { cn } from "@/lib/utils";

const MODE_ICONS: Record<PaymentMode, typeof Banknote> = { Cash: Banknote, UPI: Smartphone, Bank: Landmark };
const RECENT_SHOWN = 30;

export function PaymentsScreen({ overview, initialDue, today }: { overview: PaymentsOverview; initialDue: SearchPage; today: string }) {
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState<PaymentTarget | null>(null);
  const [showAll, setShowAll] = useState(false);
  // With nothing typed: who owes money (most overdue first). Typing searches everyone.
  const { page, shownQuery, loading } = useCustomerSearch({
    query,
    filter: query.trim() ? "all" : "dues",
    initial: initialDue,
    initialQuery: "",
  });

  const recent = showAll ? overview.recent : overview.recent.slice(0, RECENT_SHOWN);

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-[1.75rem] bg-brand p-5 text-white shadow-xl shadow-violet-600/30">
        <div className="absolute -right-10 -top-12 h-40 w-40 rounded-full border-[16px] border-white/10" aria-hidden />
        <p className="relative text-sm text-white/80">Collected today</p>
        <p className="tabular relative text-[34px] font-extrabold leading-tight tracking-tight">{formatINR(overview.today.total)}</p>
        <p className="relative text-sm text-white/80">
          {overview.today.count} payment{overview.today.count === 1 ? "" : "s"} · this month {formatINRCompact(overview.month.total)}
        </p>
        <div className="relative mt-4 grid grid-cols-3 gap-2 text-center">
          {(Object.keys(MODE_ICONS) as PaymentMode[]).map((m) => {
            const Icon = MODE_ICONS[m];
            return (
              <div key={m} className="rounded-2xl bg-white/15 px-2 py-2">
                <p className="flex items-center justify-center gap-1 text-[11px] text-white/80">
                  <Icon className="h-3.5 w-3.5" /> {m}
                </p>
                <p className="tabular text-sm font-extrabold">{formatINRCompact(overview.today.byMode[m])}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <SectionHeader title="Collect a payment" />
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Who is paying? Name or phone"
            aria-label="Find the customer who is paying"
            className={cn(inputClass, "h-14 rounded-[1.25rem] pl-12 pr-12 text-base [&::-webkit-search-cancel-button]:hidden")}
          />
          <span className="absolute right-2 top-1/2 -translate-y-1/2">
            {loading ? (
              <Loader2 className="m-2.5 h-5 w-5 animate-spin text-brand-2" />
            ) : (
              query && (
                <button type="button" onClick={() => setQuery("")} aria-label="Clear" className="grid h-10 w-10 place-items-center rounded-xl text-muted hover:bg-fg/5">
                  <X className="h-5 w-5" />
                </button>
              )
            )}
          </span>
        </div>
        <p className="mt-2 px-1 text-xs text-muted">
          {shownQuery ? `${page.total} match${page.total === 1 ? "" : "es"}` : `${page.total} customers with dues · most overdue first`} — tap a group to collect
        </p>

        <ul className={cn("mt-3 space-y-3 transition-opacity", loading && "opacity-60")}>
          {page.results.slice(0, 10).map((r) => (
            <li key={r.id}>
              <CollectCard result={r} onPick={setTarget} />
            </li>
          ))}
        </ul>
        {page.results.length === 0 && (
          <EmptyState icon={HandCoins} title={shownQuery ? "No one matches" : "Nothing due right now"} description={shownQuery ? "Try part of the name or phone number." : undefined} />
        )}
        {page.results.length > 10 && (
          <p className="mt-2 text-center text-xs text-muted">Showing 10 — type a name to find others.</p>
        )}
      </section>

      <section>
        <SectionHeader title={`This month (${overview.month.count})`} />
        {overview.recent.length === 0 ? (
          <Card>
            <EmptyState icon={Receipt} title="No payments yet this month" />
          </Card>
        ) : (
          <Card className="px-3 py-1">
            <ul className="divide-y divide-line">
              {recent.map((p) => {
                const Icon = MODE_ICONS[p.mode];
                return (
                  <li key={p.id}>
                    <Link href={`/receipts/${p.id}`} className="flex items-center gap-3 rounded-2xl px-1 py-3 transition hover:bg-fg/[0.04]">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-paid-bg text-paid">
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold">{p.customerName}</p>
                        <p className="truncate text-xs text-muted">
                          {p.groupName} · M{p.monthNo} · {p.paidOn === today ? "Today" : formatDate(p.paidOn)}
                          {p.recordedBy && ` · ${p.recordedBy}`}
                        </p>
                      </div>
                      <span className="tabular shrink-0 text-sm font-extrabold">{formatINR(p.amount)}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
                    </Link>
                  </li>
                );
              })}
            </ul>
            {!showAll && overview.recent.length > RECENT_SHOWN && (
              <Button variant="ghost" className="w-full" onClick={() => setShowAll(true)}>
                Show all {overview.recent.length}
              </Button>
            )}
          </Card>
        )}
      </section>

      <RecordPaymentSheet target={target} onClose={() => setTarget(null)} today={today} />
    </div>
  );
}

/** One customer with a tappable row per group; tapping opens the payment sheet. */
function CollectCard({ result: r, onPick }: { result: SearchResult; onPick: (t: PaymentTarget) => void }) {
  return (
    <Card className="p-3">
      <div className="flex items-center gap-3 px-1">
        <UserAvatar name={r.name} className="h-10 w-10 rounded-xl text-xs" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">{r.name}</p>
          <p className="tabular truncate text-xs text-muted">
            {formatPhone(r.phone)}
            {r.area && ` · ${r.area}`}
          </p>
        </div>
        {r.totalOutstanding > 0 && (
          <span className={cn("tabular text-sm font-extrabold", r.totalOverdue > 0 ? "text-overdue" : "text-fg")}>{formatINR(r.totalOutstanding)}</span>
        )}
      </div>
      {r.groups.length === 0 ? (
        <p className="mt-2 px-1 text-xs text-muted">Not in any group</p>
      ) : (
        <div className="mt-2 grid gap-1.5">
          {r.groups.map((g) => (
            <button
              key={g.membershipId}
              type="button"
              onClick={() =>
                onPick({
                  membershipId: g.membershipId,
                  customerName: r.name,
                  customerPhone: r.phone,
                  groupName: g.groupName,
                  ticketNo: g.ticketNo,
                  paidTotal: g.paidTotal,
                  schedule: g.schedule,
                })
              }
              className="flex items-center gap-2 rounded-2xl border border-line px-3 py-2.5 text-left text-xs transition hover:border-brand-2/50 hover:bg-brand-2/[0.06] active:scale-[0.99]"
            >
              <span className="min-w-0 flex-1 truncate font-semibold">{g.groupName}</span>
              <span className="tabular shrink-0 text-muted">#{g.ticketNo}</span>
              <span className={cn("tabular w-20 shrink-0 text-right font-bold", g.overdueAmount > 0 ? "text-overdue" : g.outstanding > 0 ? "text-partial" : "text-paid")}>
                {g.outstanding > 0 ? formatINR(g.outstanding) : "Paid up"}
              </span>
              <HandCoins className="h-4 w-4 shrink-0 text-brand-2" />
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}
