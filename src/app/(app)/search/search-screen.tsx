"use client";

import { Loader2, Search, SearchX, Trophy, UserPlus, UsersRound, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { searchParamsFor, useCustomerSearch } from "@/components/features/use-customer-search";
import { UserAvatar } from "@/components/features/user-avatar";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { inputClass } from "@/components/ui/input";
import { formatINR, formatPhone } from "@/lib/format";
import { highlightParts, queryDigits } from "@/lib/search";
import type { SearchFilter, SearchPage, SearchResult } from "@/lib/services/search";
import { cn } from "@/lib/utils";

const FILTERS: { key: SearchFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "dues", label: "With dues" },
  { key: "multi", label: "In 2+ groups" },
];

export function SearchScreen({
  initialQuery,
  initialFilter,
  initial,
  canAdd,
}: {
  initialQuery: string;
  initialFilter: SearchFilter;
  initial: SearchPage;
  canAdd: boolean;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState<SearchFilter>(initialFilter);
  const inputRef = useRef<HTMLInputElement>(null);

  // Coming "back" here can restore the page as it was first rendered (no search text) while
  // the address bar holds the latest search. Trust the address bar and re-run that search.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlQuery = params.get("q") ?? "";
    const urlFilter = FILTERS.find((f) => f.key === params.get("filter"))?.key ?? "all";
    if (urlQuery !== initialQuery || urlFilter !== initialFilter) {
      setQuery(urlQuery);
      setFilter(urlFilter);
    }
  }, [initialQuery, initialFilter]);

  const { page, shownQuery, loading, loadingMore, error, retry, loadMore } = useCustomerSearch({
    query,
    filter,
    initial,
    initialQuery,
    // Keep the search in the address bar so "back" from a profile returns here.
    onResults: (q, f) => {
      const params = searchParamsFor(q, f).toString();
      window.history.replaceState(null, "", params ? `?${params}` : window.location.pathname);
    },
  });

  const trimmed = query.trim();
  const digits = queryDigits(trimmed);
  const newCustomerHref = `/customers/new?${new URLSearchParams(digits.length >= 6 ? { phone: digits } : trimmed ? { name: trimmed } : {})}`;

  return (
    <div className="space-y-4">
      <div className="sticky top-[calc(env(safe-area-inset-top)+4.5rem)] z-30 -mx-4 space-y-3 bg-bg/80 px-4 pb-3 pt-1 backdrop-blur-xl">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden />
            <input
              ref={inputRef}
              type="search"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              autoFocus={!initialQuery}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Name or phone number"
              aria-label="Search customers by name or phone"
              className={cn(inputClass, "h-14 rounded-[1.25rem] pl-12 pr-12 text-base [&::-webkit-search-cancel-button]:hidden")}
            />
            <span className="absolute right-2 top-1/2 -translate-y-1/2">
              {loading ? (
                <Loader2 className="m-2.5 h-5 w-5 animate-spin text-brand-2" aria-label="Searching" />
              ) : (
                query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      inputRef.current?.focus();
                    }}
                    aria-label="Clear search"
                    className="grid h-10 w-10 place-items-center rounded-xl text-muted transition hover:bg-fg/5 hover:text-fg"
                  >
                    <X className="h-5 w-5" />
                  </button>
                )
              )}
            </span>
          </div>
          {canAdd && (
            <Link href={newCustomerHref} aria-label="New customer" className={cn(buttonVariants({ size: "icon" }), "h-14 w-14 rounded-[1.25rem]")}>
              <UserPlus className="h-5 w-5" />
            </Link>
          )}
        </div>

        <div className="flex gap-2" role="group" aria-label="Filter customers">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              aria-pressed={filter === f.key}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-bold transition",
                filter === f.key ? "border-transparent bg-fg text-bg" : "border-line text-muted hover:text-fg",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <p className="px-1 text-xs text-muted" aria-live="polite">
        {shownQuery !== trimmed
          ? "Searching…"
          : shownQuery
            ? `${page.total} ${page.total === 1 ? "match" : "matches"} for “${shownQuery}”`
            : `${page.total} customers · most overdue first`}
      </p>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-overdue-bg px-3 py-2 text-sm font-semibold text-overdue">
          Couldn&apos;t search right now. Check your connection.
          <Button size="sm" variant="glass" onClick={retry}>
            Retry
          </Button>
        </div>
      )}

      {page.results.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title={shownQuery ? `No one matches “${shownQuery}”` : "No customers here"}
          description={shownQuery ? "Try part of the name, the area, or the last digits of the phone number." : "Try a different filter."}
          action={
            canAdd && shownQuery ? (
              <Link href={newCustomerHref} className={buttonVariants()}>
                <UserPlus className="h-4 w-4" /> Add as new customer
              </Link>
            ) : undefined
          }
        />
      ) : (
        <ul className={cn("space-y-3 transition-opacity", loading && "opacity-60")}>
          {page.results.map((r) => (
            <li key={r.id}>
              <ResultCard result={r} query={shownQuery} />
            </li>
          ))}
        </ul>
      )}

      {page.hasMore && (
        <Button variant="glass" size="lg" className="w-full" onClick={loadMore} disabled={loadingMore}>
          {loadingMore && <Loader2 className="h-5 w-5 animate-spin" />}
          Show more ({page.total - page.results.length} left)
        </Button>
      )}
    </div>
  );
}

function ResultCard({ result: r, query }: { result: SearchResult; query: string }) {
  return (
    <Link
      href={`/customers/${r.id}`}
      className="block rounded-3xl transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Card className="p-4 hover:bg-fg/[0.04]">
        <div className="flex items-start gap-3">
          <UserAvatar name={r.name} />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] font-bold">
              <span className="truncate">
                {highlightParts(r.name, query).map((part, i) =>
                  part.match ? (
                    <mark key={i} className="rounded bg-brand-2/25 px-0.5 text-fg">
                      {part.text}
                    </mark>
                  ) : (
                    <span key={i}>{part.text}</span>
                  ),
                )}
              </span>
              {r.sameNameCount > 0 && (
                <span className="rounded-full bg-partial-bg px-2 py-0.5 text-[10px] font-bold text-partial">
                  {r.sameNameCount + 1} with this name
                </span>
              )}
            </p>
            <p className={cn("tabular truncate text-xs", r.sameNameCount > 0 ? "font-semibold text-fg" : "text-muted")}>
              {formatPhone(r.phone)}
              {r.area && ` · ${r.area}`}
            </p>
          </div>
          <div className="shrink-0 text-right">
            {r.totalOutstanding > 0 ? (
              <>
                <p className={cn("tabular text-sm font-extrabold", r.totalOverdue > 0 ? "text-overdue" : "text-fg")}>{formatINR(r.totalOutstanding)}</p>
                <p className="text-[10px] font-semibold text-muted">{r.totalOverdue > 0 ? "overdue" : "due"}</p>
              </>
            ) : (
              <p className="text-xs font-bold text-paid">{r.groups.length ? "All paid" : ""}</p>
            )}
          </div>
        </div>

        {r.groups.length === 0 ? (
          <p className="mt-3 flex items-center gap-1.5 rounded-xl bg-fg/[0.04] px-3 py-2 text-xs text-muted">
            <UsersRound className="h-3.5 w-3.5" /> Not in any group yet
          </p>
        ) : (
          <ul className="mt-3 space-y-1.5 border-l-2 border-line pl-3">
            {r.groups.map((g) => (
              <li key={g.groupId} className="flex items-center gap-2 text-xs">
                <span className="min-w-0 flex-1 truncate font-semibold">{g.groupName}</span>
                <span className="tabular shrink-0 text-muted">#{g.ticketNo}</span>
                <span className="tabular shrink-0 text-muted">
                  {g.monthsPaid}/{g.durationMonths} paid
                </span>
                <span
                  className={cn(
                    "tabular w-[4.5rem] shrink-0 text-right font-bold",
                    g.overdueAmount > 0 ? "text-overdue" : g.outstanding > 0 ? "text-partial" : "text-paid",
                  )}
                >
                  {g.outstanding > 0 ? `${formatINR(g.outstanding)}` : "₹0 due"}
                </span>
                {g.hasWon ? (
                  <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-label="Won the auction" />
                ) : (
                  <span className="w-3.5 shrink-0" aria-hidden />
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </Link>
  );
}
