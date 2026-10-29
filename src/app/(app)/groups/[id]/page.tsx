import { CalendarDays, TriangleAlert, UsersRound } from "lucide-react";
import { notFound } from "next/navigation";
import { canEnterAuction, toAuctionGroup } from "@/lib/auction";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { todayISO } from "@/lib/dates";
import { formatINR, formatINRCompact } from "@/lib/format";
import { getCustomerOptions, getGroupDetail } from "@/lib/services/groups";
import { AddMembersSheet } from "./add-members-sheet";
import { DeleteGroupSheet } from "./delete-group-sheet";
import { EditGroupSheet } from "./edit-group-sheet";
import { EnterAuctionButton } from "./enter-auction-button";
import { GroupTabs } from "./group-tabs";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const detail = await getGroupDetail((await params).id);
  return { title: detail?.group.name ?? "Group" };
}

export default async function GroupPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; enter?: string; filter?: string }>;
}) {
  const [{ id }, { tab, enter, filter }, me] = await Promise.all([params, searchParams, requireUser()]);
  const detail = await getGroupDetail(id);
  if (!detail) notFound();

  const { group, summary, members } = detail;
  const openPlaces = group.memberLimit - members.length;
  const canEdit = can(me.role, "groups.manage");
  const canAdd = can(me.role, "customers.manage") && group.status === "Active" && openPlaces > 0;
  const customers = canAdd ? await getCustomerOptions() : [];
  const canAuction = can(me.role, "auctions.manage");
  const auctionGroup = canAuction && group.status === "Active" ? toAuctionGroup(detail) : null;
  const today = todayISO();

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-[1.75rem] bg-brand p-5 text-white shadow-xl shadow-violet-600/30">
        <div className="absolute -right-12 -top-14 h-44 w-44 rounded-full border-[18px] border-white/10" aria-hidden />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="rounded-full bg-white/20 px-2.5 py-1">{group.status}</span>
            <span className="flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1">
              <CalendarDays className="h-3.5 w-3.5" /> Month {summary.currentMonth} of {group.durationMonths}
            </span>
          </div>
          <h2 className="mt-3 text-2xl font-extrabold leading-tight tracking-tight">{group.name}</h2>
          <p className="tabular mt-1 text-sm text-white/85">
            {formatINR(group.chitValue)} chit · {formatINR(group.monthlyInstallment)}/month
          </p>

          <dl className="mt-5 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-white/15 px-2 py-2.5">
              <dt className="flex items-center justify-center gap-1 text-[11px] text-white/80">
                <UsersRound className="h-3.5 w-3.5" /> Members
              </dt>
              <dd className="tabular text-lg font-extrabold">
                {members.length}
                <span className="text-xs font-semibold text-white/70">/{group.memberLimit}</span>
              </dd>
            </div>
            <div className="rounded-2xl bg-white/15 px-2 py-2.5">
              <dt className="text-[11px] text-white/80">This month</dt>
              <dd className="tabular text-lg font-extrabold">{summary.collectionPercent}%</dd>
            </div>
            <div className="rounded-2xl bg-white/15 px-2 py-2.5">
              <dt className="flex items-center justify-center gap-1 text-[11px] text-white/80">
                <TriangleAlert className="h-3.5 w-3.5" /> Overdue
              </dt>
              <dd className="tabular text-lg font-extrabold">{summary.overdueAmount ? formatINRCompact(summary.overdueAmount) : "₹0"}</dd>
            </div>
          </dl>

          {(canAdd || canEdit || auctionGroup) && (
            <div className="mt-4 flex flex-wrap gap-2">
              {auctionGroup && (
                <EnterAuctionButton
                  group={auctionGroup}
                  today={today}
                  canEnter={canEnterAuction(auctionGroup, today)}
                  autoOpen={enter === "1"}
                />
              )}
              {canAdd && (
                <AddMembersSheet
                  groupId={group.id}
                  customers={customers}
                  memberCustomerIds={members.map((m) => m.customerId)}
                  openPlaces={openPlaces}
                />
              )}
              {canEdit && <EditGroupSheet group={group} memberCount={members.length} termsLocked={detail.termsLocked} />}
              {canEdit && (
                <DeleteGroupSheet
                  groupId={group.id}
                  groupName={group.name}
                  memberCount={members.length}
                  collected={members.reduce((sum, m) => sum + m.paidTotal, 0)}
                  auctionCount={detail.auctions.length}
                />
              )}
            </div>
          )}
        </div>
      </section>

      <GroupTabs
        detail={detail}
        initialTab={tab}
        initialFilter={filter}
        canRecord={can(me.role, "payments.record")}
        canManageAuctions={canAuction}
        canViewReports={can(me.role, "reports.view")}
        today={today}
      />
    </div>
  );
}
