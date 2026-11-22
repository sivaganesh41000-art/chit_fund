import { CalendarDays, Trophy } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { ProgressRing } from "@/components/ui/progress-ring";
import { formatINRCompact } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { GroupSummary } from "@/types";

export function GroupCard({ group, className, compact = false }: { group: GroupSummary; className?: string; compact?: boolean }) {
  const collectionTone =
    group.collectionPercent >= 80 ? "bg-paid" : group.collectionPercent >= 50 ? "bg-partial" : "bg-overdue";

  if (compact) {
    return (
      <Link
        href={`/groups/${group.id}`}
        className={cn(
          "flex items-center gap-3 rounded-2xl bg-elev px-3.5 py-3 shadow-soft transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
      >
        <ProgressRing value={group.collectionPercent} max={100} size={44} stroke={5}>
          <span className="tabular text-[10px] font-extrabold">{group.collectionPercent}%</span>
        </ProgressRing>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">{group.name}</p>
          <p className="tabular truncate text-xs text-muted">
            {formatINRCompact(group.chitValue)} chit · Month {group.currentMonth}/{group.durationMonths} · {group.memberCount}/{group.memberLimit} members
          </p>
        </div>
        {group.status === "Completed" ? (
          <span className="shrink-0 rounded-full bg-upcoming-bg px-2.5 py-1 text-[11px] font-bold text-upcoming">Completed</span>
        ) : group.overdueCount > 0 ? (
          <span className="shrink-0 rounded-full bg-overdue-bg px-2.5 py-1 text-[11px] font-bold text-overdue">{group.overdueCount} overdue</span>
        ) : (
          <span className="shrink-0 rounded-full bg-paid-bg px-2.5 py-1 text-[11px] font-bold text-paid">All clear</span>
        )}
      </Link>
    );
  }

  return (
    <Link
      href={`/groups/${group.id}`}
      className={cn(
        "block rounded-3xl transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <Card className="h-full p-4 hover:bg-fg/[0.04]">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-bold tracking-tight">{group.name}</p>
            <p className="tabular mt-0.5 text-xs text-muted">{formatINRCompact(group.chitValue)} chit</p>
          </div>
          {group.status === "Completed" ? (
            <span className="shrink-0 rounded-full bg-upcoming-bg px-2.5 py-1 text-[11px] font-bold text-upcoming">
              Completed
            </span>
          ) : group.overdueCount > 0 ? (
            <span className="shrink-0 rounded-full bg-overdue-bg px-2.5 py-1 text-[11px] font-bold text-overdue">
              {group.overdueCount} overdue
            </span>
          ) : (
            <span className="shrink-0 rounded-full bg-paid-bg px-2.5 py-1 text-[11px] font-bold text-paid">
              All clear
            </span>
          )}
        </div>

        <div className="mt-4 flex items-center gap-4">
          <ProgressRing value={group.memberCount} max={group.memberLimit} size={60} stroke={6}>
            <span className="text-center leading-none">
              <span className="tabular block text-sm font-extrabold">{group.memberCount}</span>
              <span className="tabular block text-[9px] font-semibold text-muted">/{group.memberLimit}</span>
            </span>
          </ProgressRing>

          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <CalendarDays className="h-3.5 w-3.5" />
              Month <span className="tabular font-bold text-fg">{group.currentMonth}</span> of{" "}
              <span className="tabular">{group.durationMonths}</span>
            </div>
            <div>
              <div className="mb-1 flex justify-between text-[11px] font-semibold">
                <span className="text-muted">Collected</span>
                <span className="tabular">{group.collectionPercent}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-fg/10">
                <div className={cn("h-full rounded-full", collectionTone)} style={{ width: `${group.collectionPercent}%` }} />
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-1.5 border-t border-line pt-3 text-xs text-muted">
          <Trophy className="h-3.5 w-3.5 text-amber-400" />
          {group.lastWinner ? (
            <>
              Last auction: <span className="truncate font-semibold text-fg">{group.lastWinner}</span>
            </>
          ) : (
            "No auction yet"
          )}
        </div>
      </Card>
    </Link>
  );
}
