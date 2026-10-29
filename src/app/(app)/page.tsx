import { ChevronRight, LayoutGrid, PartyPopper, TriangleAlert, UserX, UsersRound } from "lucide-react";
import Link from "next/link";
import { CollectionHero } from "@/components/features/collection-hero";
import { GroupCard } from "@/components/features/group-card";
import { PendingRow } from "@/components/features/pending-row";
import { StatCard } from "@/components/features/stat-card";
import { buttonVariants } from "@/components/ui/button";
import { Card, SectionHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth/session";
import { formatLongDate, greeting } from "@/lib/format";
import { getDashboard } from "@/lib/services/dashboard";

const PENDING_PREVIEW = 6;

export default async function DashboardPage() {
  const now = new Date();
  const [{ stats, groups, pending }, user] = await Promise.all([getDashboard(), requireUser()]);
  const firstName = user.name.split(/\s+/)[0];

  return (
    <div className="space-y-7">
      <header className="px-1">
        <p className="text-sm font-medium text-muted">{formatLongDate(now)}</p>
        <h1 className="mt-0.5 text-2xl font-extrabold leading-tight tracking-tight">
          {greeting(now)}, <span className="text-brand">{firstName}</span> 👋
        </h1>
      </header>

      <CollectionHero collected={stats.monthCollected} expected={stats.monthExpected} />

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Active groups" value={stats.activeGroups} icon={LayoutGrid} tone="indigo" />
        <StatCard label="Total customers" value={stats.totalCustomers} icon={UsersRound} tone="emerald" />
        <StatCard label="Total overdue" value={stats.totalOverdue} format="inrCompact" icon={TriangleAlert} tone="rose" />
        <StatCard
          label="Defaulters"
          value={stats.defaulters}
          icon={UserX}
          tone="amber"
          hint={stats.defaulters > 0 ? "Needs follow-up" : undefined}
        />
      </section>

      <section>
        <SectionHeader
          title="Your groups"
          action={
            <Link href="/groups" className="flex items-center text-sm font-semibold text-brand-2">
              See all <ChevronRight className="h-4 w-4" />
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
          <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 lg:grid-cols-3">
            {groups.map((group) => (
              <GroupCard key={group.id} group={group} className="w-[82%] shrink-0 snap-center md:w-auto" />
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionHeader
          title="Pending collections"
          action={
            pending.length > 0 && (
              <span className="rounded-full bg-overdue-bg px-2.5 py-1 text-xs font-bold text-overdue">
                {pending.length} {pending.length === 1 ? "member" : "members"}
              </span>
            )
          }
        />
        {pending.length === 0 ? (
          <Card>
            <EmptyState icon={PartyPopper} title="All collected!" description="Nobody has a pending installment right now." />
          </Card>
        ) : (
          <Card className="px-4 py-1">
            <ul className="divide-y divide-line">
              {pending.slice(0, PENDING_PREVIEW).map((due) => (
                <PendingRow key={due.id} due={due} />
              ))}
            </ul>
            {pending.length > PENDING_PREVIEW && (
              <Link
                href="/payments"
                className="flex items-center justify-center gap-1 border-t border-line py-3 text-sm font-semibold text-brand-2"
              >
                See all {pending.length} pending <ChevronRight className="h-4 w-4" />
              </Link>
            )}
          </Card>
        )}
      </section>
    </div>
  );
}
