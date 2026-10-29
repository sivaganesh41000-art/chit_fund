import { Check, ChevronRight, Gavel, LayoutGrid, ShieldAlert, Trophy } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, SectionHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { todayISO } from "@/lib/dates";
import { formatDate, formatINR } from "@/lib/format";
import { getAuctionOverview } from "@/lib/services/auctions";
import { cn } from "@/lib/utils";

export const metadata = { title: "Enter auction" };

/** "+" → Enter Auction: pick a group, then its auction sheet opens. Owner only. */
export default async function AuctionsPage() {
  const me = await requireUser();
  if (!can(me.role, "auctions.manage")) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Owner only"
        description="Only the owner enters auction results. You can see every group's winners on its Auctions tab."
        action={
          <Link href="/groups" className={buttonVariants({ variant: "glass" })}>
            Go to groups
          </Link>
        }
      />
    );
  }

  const { groups, recent } = await getAuctionOverview(todayISO());
  const pending = groups.filter((g) => g.pending).length;

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-amber-400 via-orange-500 to-pink-500 p-5 text-white shadow-xl shadow-orange-500/30">
        <div className="absolute -right-10 -top-12 h-40 w-40 rounded-full border-[16px] border-white/15" aria-hidden />
        <Gavel className="absolute bottom-3 right-4 h-20 w-20 rotate-12 text-white/15" aria-hidden />
        <p className="relative text-sm font-semibold text-white/85">Auctions</p>
        <h2 className="relative mt-1 text-2xl font-extrabold leading-tight tracking-tight">
          {pending ? `${pending} ${pending === 1 ? "group is" : "groups are"} waiting` : "All up to date"}
        </h2>
        <p className="relative mt-1 max-w-[16rem] text-sm text-white/85">
          {pending ? "Pick a group to enter this month's winner, discount and prize." : "Every active group has this month's result."}
        </p>
      </section>

      {groups.length === 0 ? (
        <EmptyState
          icon={LayoutGrid}
          title="No active groups"
          description="Auctions can be entered for active groups."
          action={
            <Link href="/groups/new" className={buttonVariants()}>
              Create a group
            </Link>
          }
        />
      ) : (
        <section>
          <SectionHeader title="Pick a group" />
          <Card className="px-2 py-1">
            <ul className="divide-y divide-line">
              {groups.map((g) => (
                <li key={g.id}>
                  <Link
                    href={g.nextMonth ? `/groups/${g.id}?tab=auctions&enter=1` : `/groups/${g.id}?tab=auctions`}
                    className="flex items-center gap-3 rounded-2xl px-2 py-3 transition hover:bg-fg/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span
                      className={cn(
                        "grid h-11 w-11 shrink-0 place-items-center rounded-2xl",
                        g.pending ? "bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-md shadow-amber-500/30" : "bg-paid-bg text-paid",
                      )}
                    >
                      {g.pending ? <Gavel className="h-5 w-5" /> : <Check className="h-5 w-5" strokeWidth={2.5} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">{g.name}</p>
                      <p className="mt-1 flex min-w-0 items-center gap-2 text-xs text-muted">
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold",
                            g.pending ? "bg-amber-400/15 text-amber-600 dark:text-amber-300" : "bg-fg/[0.06] text-muted",
                          )}
                        >
                          {g.pending ? `Enter Month ${g.nextMonth}` : g.nextMonth ? `Month ${g.nextMonth} next` : "Done"}
                        </span>
                        <span className="tabular truncate">
                          Month {g.currentMonth} of {g.durationMonths} · {g.yetToWin} yet to win
                        </span>
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      {recent.length > 0 && (
        <section>
          <SectionHeader title="Latest results" />
          <Card className="px-3 py-1">
            <ul className="divide-y divide-line">
              {recent.map((a) => (
                <li key={a.id}>
                  <Link
                    href={`/groups/${a.groupId}?tab=auctions`}
                    className="flex items-center gap-3 rounded-2xl px-1 py-3 transition hover:bg-fg/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-amber-400/15">
                      <Trophy className="h-4 w-4 text-amber-500" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">{a.winnerName}</p>
                      <p className="truncate text-xs text-muted">
                        {a.groupName} · Month {a.monthNo} · {formatDate(a.auctionDate)}
                      </p>
                    </div>
                    <span className="tabular shrink-0 text-sm font-extrabold text-paid">{formatINR(a.prizeAmountPaid)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}
    </div>
  );
}
