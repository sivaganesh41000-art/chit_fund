import { ChevronRight, FileBarChart, Gavel, HandCoins, LayoutGrid, TrendingUp, UserPlus } from "lucide-react";
import Link from "next/link";
import { GroupCard } from "@/components/features/group-card";
import { NextPersonCard, RouteList } from "@/components/features/home-collect";
import { MonthWall } from "@/components/features/month-wall";
import { buttonVariants } from "@/components/ui/button";
import { Card, SectionHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { todayISO } from "@/lib/dates";
import { formatDate, formatINR, formatLongDate, greeting } from "@/lib/format";
import { getDashboard } from "@/lib/services/dashboard";
import { cn } from "@/lib/utils";

const QUICK_ACTIONS = [
  { href: "/payments", label: "Collect", icon: HandCoins },
  { href: "/customers/new", label: "Customer", icon: UserPlus },
  { href: "/auctions", label: "Auctions", icon: Gavel },
  { href: "/reports", label: "Reports", icon: FileBarChart },
];

function Tile({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint: string; tone?: "navy" | "late" }) {
  return (
    <div className={cn("rounded-3xl p-4 shadow-soft", tone === "navy" ? "bg-brand text-white" : "bg-elev")}>
      <p className={cn("text-xs font-semibold", tone === "navy" ? "text-white/70" : "text-muted")}>{label}</p>
      <p className={cn("font-display mt-1.5 text-[34px] font-bold leading-none", tone === "late" && "text-overdue")}>{value}</p>
      <p className={cn("mt-1.5 text-xs", tone === "navy" ? "text-white/70" : "text-muted")}>{hint}</p>
    </div>
  );
}

export default async function DashboardPage() {
  const now = new Date();
  const today = todayISO(now);
  const [{ stats, groups, pending, paidToday, recent, calendar, ageing, membersTotal }, user] = await Promise.all([
    getDashboard(today),
    requireUser(),
  ]);
  const firstName = user.name.split(/\s+/)[0];

  const late = pending.filter((p) => p.status === "overdue").length;
  const dueNow = pending.length - late;
  const upToDate = Math.max(membersTotal - pending.length, 0);
  const groupsLate = new Set(pending.filter((p) => p.status === "overdue").map((p) => p.groupId)).size;

  return (
    <div className="space-y-7">
      <header className="px-1">
        <p className="text-sm font-medium text-muted">{formatLongDate(now)}</p>
        <h1 className="mt-0.5 text-2xl font-bold leading-tight">
          {greeting(now)}, {firstName}
        </h1>
      </header>

      {/* Control room: counts of people, not money */}
      <section className="grid grid-cols-2 gap-3">
        <Tile tone="navy" label="Due now" value={dueNow} hint={dueNow === 1 ? "person to meet" : "people to meet"} />
        <Tile tone="late" label="Running late" value={late} hint={`across ${groupsLate} ${groupsLate === 1 ? "group" : "groups"}`} />
        <Tile label="Active groups" value={stats.activeGroups} hint={`${stats.totalCustomers} customers`} />
        <Tile
          label="Paid up"
          value={
            <>
              {upToDate}
              <span className="text-lg font-semibold text-muted">/{membersTotal}</span>
            </>
          }
          hint="members up to date"
        />
      </section>

      <nav aria-label="Quick actions" className="grid grid-cols-4 gap-2">
        {QUICK_ACTIONS.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="flex flex-col items-center gap-1.5 rounded-2xl bg-elev px-1 py-3 text-xs font-bold shadow-soft transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-fg/5">
              <Icon className="h-[18px] w-[18px]" />
            </span>
            {label}
          </Link>
        ))}
      </nav>

      {can(user.role, "reports.view") && (
        <Link
          href="/month"
          className="flex items-center gap-3 rounded-3xl bg-elev p-4 shadow-soft transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand text-white">
            <TrendingUp className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="font-display block text-base font-bold">Month collection</span>
            <span className="block text-xs text-muted">Everything collected this month, from every group</span>
          </span>
          <ChevronRight className="h-5 w-5 text-muted" />
        </Link>
      )}

      <section>
        <SectionHeader title="Who needs you now" />
        <NextPersonCard pending={pending} today={today} />
      </section>

      <section>
        <SectionHeader title="Today's route" />
        <RouteList pending={pending} paidToday={paidToday} today={today} />
      </section>

      <section>
        <SectionHeader title="Your month" />
        <MonthWall today={today} calendar={calendar} ageing={ageing} />
      </section>

      <section>
        <SectionHeader
          title="Your groups"
          action={
            <Link href="/groups" className="text-sm font-semibold text-brand-2">
              See all
            </Link>
          }
        />
        {groups.length === 0 ? (
          <Card>
            <EmptyState
              icon={LayoutGrid}
              title="No active groups yet"
              description="Create your first chit group to start tracking collections."
              action={
                <Link href="/groups/new" className={buttonVariants()}>
                  Create group
                </Link>
              }
            />
          </Card>
        ) : (
          <div className="space-y-2">
            {groups.map((group) => (
              <GroupCard key={group.id} group={group} compact />
            ))}
          </div>
        )}
      </section>

      {recent.length > 0 && (
        <section>
          <SectionHeader title="Recently collected" />
          <Card className="px-4 py-1">
            <ul className="divide-y divide-line">
              {recent.map((p) => (
                <li key={p.id}>
                  <Link href={`/customers/${p.customerId}`} className="flex items-center justify-between gap-3 py-3">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold">{p.customerName}</span>
                      <span className="block truncate text-xs text-muted">
                        {p.groupName} · {formatDate(p.paidOn)}
                      </span>
                    </span>
                    <span className="tabular shrink-0 text-sm font-bold text-paid">{formatINR(p.amount)}</span>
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
