"use client";

import { ChevronRight, Loader2, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useCustomerSearch } from "@/components/features/use-customer-search";
import { UserAvatar } from "@/components/features/user-avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { inputClass } from "@/components/ui/input";
import { formatINR, formatPhone } from "@/lib/format";
import type { SearchPage } from "@/lib/services/search";
import { cn } from "@/lib/utils";

/** Pick whose statement to open: the same live search as the Search tab. */
export function StatementPicker({ initial }: { initial: SearchPage }) {
  const [query, setQuery] = useState("");
  const { page, loading, loadingMore, error, retry, loadMore } = useCustomerSearch({ query, filter: "all", initial, initialQuery: "" });

  return (
    <div className="space-y-4">
      <p className="px-1 text-sm text-muted">Whose statement? Search by name or phone.</p>
      <label className="relative block">
        <span className="sr-only">Search customers</span>
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Name or phone"
          autoFocus
          enterKeyHint="search"
          className={cn(inputClass, "pl-12")}
        />
        {loading && <Loader2 className="absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 animate-spin text-muted" />}
      </label>

      {error && (
        <Card className="flex items-center justify-between p-3 text-sm">
          Couldn&apos;t search. <Button size="sm" variant="glass" onClick={retry}>Try again</Button>
        </Card>
      )}

      {page.results.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted">No customers match &ldquo;{query}&rdquo;</p>
      ) : (
        <Card className="space-y-1 p-2">
          {page.results.map((c) => (
            <Link
              key={c.id}
              href={`/reports/statement?customer=${c.id}`}
              className="flex items-center gap-3 rounded-2xl px-2 py-2.5 transition hover:bg-fg/[0.04] active:scale-[0.99]"
            >
              <UserAvatar name={c.name} className="h-10 w-10 rounded-xl text-sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold">{c.name}</span>
                <span className="block truncate text-xs text-muted">
                  {formatPhone(c.phone)}
                  {c.area && ` · ${c.area}`} · {c.groups.length} {c.groups.length === 1 ? "group" : "groups"}
                </span>
              </span>
              {c.totalOverdue > 0 && <span className="tabular text-xs font-bold text-overdue">{formatINR(c.totalOverdue)}</span>}
              <ChevronRight className="h-5 w-5 shrink-0 text-muted" />
            </Link>
          ))}
          {page.hasMore && (
            <Button variant="ghost" className="w-full" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? <Loader2 className="h-4 w-4 animate-spin" /> : "Show more"}
            </Button>
          )}
        </Card>
      )}
    </div>
  );
}
