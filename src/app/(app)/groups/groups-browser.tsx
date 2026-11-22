"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowDownUp, Plus, Search, SearchX } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { GroupCard } from "@/components/features/group-card";
import { EmptyState } from "@/components/ui/empty-state";
import { inputClass } from "@/components/ui/input";
import { formatINRCompact } from "@/lib/format";
import { MAX_MEMBERS, MIN_MEMBERS } from "@/lib/rules";
import { cn } from "@/lib/utils";
import type { GroupSummary } from "@/types";

const STATUS_FILTERS = ["Active", "Completed", "All"] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

const SORTS = {
  overdue: { label: "Most overdue", compare: (a: GroupSummary, b: GroupSummary) => b.overdueAmount - a.overdueAmount },
  name: { label: "Name (A–Z)", compare: (a: GroupSummary, b: GroupSummary) => a.name.localeCompare(b.name) },
  newest: { label: "Newest first", compare: (a: GroupSummary, b: GroupSummary) => b.startDate.localeCompare(a.startDate) },
  oldest: { label: "Oldest first", compare: (a: GroupSummary, b: GroupSummary) => a.startDate.localeCompare(b.startDate) },
} as const;
type SortKey = keyof typeof SORTS;

export function GroupsBrowser({ groups, canCreate }: { groups: GroupSummary[]; canCreate: boolean }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("Active");
  const [sort, setSort] = useState<SortKey>("overdue");

  const counts = useMemo(
    () => ({
      Active: groups.filter((g) => g.status === "Active").length,
      Completed: groups.filter((g) => g.status === "Completed").length,
      All: groups.length,
    }),
    [groups],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groups
      .filter((g) => status === "All" || g.status === status)
      .filter((g) => !q || g.name.toLowerCase().includes(q))
      .sort((a, b) => SORTS[sort].compare(a, b) || a.name.localeCompare(b.name));
  }, [groups, query, status, sort]);

  const overdueTotal = visible.reduce((sum, g) => sum + g.overdueAmount, 0);

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search groups"
          aria-label="Search groups"
          className={cn(inputClass, "pl-11")}
        />
      </div>

      <div className="flex items-center gap-2">
        <div role="tablist" aria-label="Group status" className="glass flex flex-1 rounded-2xl p-1">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              role="tab"
              aria-selected={status === s}
              onClick={() => setStatus(s)}
              className={cn(
                "relative flex-1 rounded-xl py-2 text-xs font-bold transition-colors",
                status === s ? "text-on-brand" : "text-muted hover:text-fg",
              )}
            >
              {status === s && (
                <motion.span layoutId="group-status" className="absolute inset-0 rounded-xl bg-brand" transition={{ type: "spring", stiffness: 500, damping: 40 }} />
              )}
              <span className="relative">
                {s} <span className="opacity-70">{counts[s]}</span>
              </span>
            </button>
          ))}
        </div>
        <label className="glass relative flex h-11 shrink-0 items-center gap-1.5 rounded-2xl px-3 text-xs font-bold">
          <ArrowDownUp className="h-4 w-4 text-muted" aria-hidden />
          <span className="sr-only">Sort groups</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="appearance-none bg-transparent pr-1 outline-none [&>option]:bg-elev"
          >
            {Object.entries(SORTS).map(([key, { label }]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <p className="px-1 text-xs text-muted">
        {visible.length} {visible.length === 1 ? "group" : "groups"}
        {overdueTotal > 0 && (
          <>
            {" · "}
            <span className="font-semibold text-overdue">{formatINRCompact(overdueTotal)} overdue</span>
          </>
        )}
      </p>

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {canCreate && (
          <Link
            href="/groups/new"
            className="group flex min-h-24 items-center gap-4 rounded-3xl border-2 border-dashed border-brand-2/40 bg-brand-2/[0.06] p-4 transition hover:border-brand-2/70 hover:bg-brand-2/10 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand text-white shadow-lg shadow-violet-500/30 transition group-hover:scale-105">
              <Plus className="h-6 w-6" strokeWidth={2.5} />
            </span>
            <span>
              <span className="block text-[15px] font-bold">Create new group</span>
              <span className="block text-xs text-muted">{MIN_MEMBERS}–{MAX_MEMBERS} members · pick members in 3 quick steps</span>
            </span>
          </Link>
        )}

        <AnimatePresence initial={false} mode="popLayout">
          {visible.map((group) => (
            <motion.div
              key={group.id}
              layout
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.2 }}
            >
              <GroupCard group={group} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {visible.length === 0 && (
        <EmptyState
          icon={SearchX}
          title={groups.length === 0 ? "No groups yet" : "No matching groups"}
          description={
            groups.length === 0
              ? "Create your first chit group to start collecting."
              : "Try a different name or switch the status filter."
          }
        />
      )}
    </div>
  );
}
