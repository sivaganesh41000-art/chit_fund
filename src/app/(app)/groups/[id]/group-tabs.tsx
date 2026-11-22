"use client";

import { AnimatePresence, motion } from "framer-motion";
import { BarChart3, ChevronRight, Gavel, Pencil, Phone, Trophy, UsersRound } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { GridLegend, PaymentGrid } from "@/components/features/payment-grid";
import { RecordPaymentSheet } from "@/components/features/record-payment-sheet";
import { UserAvatar } from "@/components/features/user-avatar";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { canEnterAuction, eligibleWinners, nextAuctionMonth, toAuctionGroup, type AuctionEntry } from "@/lib/auction";
import { monthOptions, type PaymentTarget } from "@/lib/collect";
import { formatDate, formatINR, formatMonthYear, formatPhone, ordinal } from "@/lib/format";
import type { GroupDetail, MemberRow } from "@/lib/services/groups";
import { cn } from "@/lib/utils";
import type { PaymentStatus } from "@/types";
import { AuctionSheet } from "./auction-sheet";

const TABS = [
  { key: "members", label: "Members" },
  { key: "payments", label: "Payments" },
  { key: "auctions", label: "Auctions" },
  { key: "info", label: "Info" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

export function GroupTabs({
  detail,
  initialTab,
  initialFilter,
  canRecord,
  canManageAuctions,
  canViewReports = false,
  today,
}: {
  detail: GroupDetail;
  initialTab?: string;
  /** e.g. "overdue" from a notification, preselects the Members filter. */
  initialFilter?: string;
  canRecord: boolean;
  canManageAuctions: boolean;
  canViewReports?: boolean;
  today: string;
}) {
  const [tab, setTab] = useState<TabKey>(TABS.some((t) => t.key === initialTab) ? (initialTab as TabKey) : "members");
  const [target, setTarget] = useState<PaymentTarget | null>(null);
  const { group } = detail;
  const collect = (m: MemberRow) =>
    setTarget({
      membershipId: m.membershipId,
      customerName: m.name,
      customerPhone: m.phone,
      groupName: group.name,
      ticketNo: m.ticketNo,
      paidTotal: m.paidTotal,
      schedule: {
        startDate: group.startDate,
        dueDay: group.dueDay,
        graceDays: group.graceDays,
        durationMonths: group.durationMonths,
        monthlyInstallment: group.monthlyInstallment,
        dividends: group.dividends,
      },
    });

  const select = (key: TabKey) => {
    setTab(key);
    // Keep the tab in the URL so refresh / back returns to it.
    window.history.replaceState(null, "", `?tab=${key}`);
  };

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Group sections" className="glass sticky top-[calc(env(safe-area-inset-top)+4.5rem)] z-30 flex rounded-2xl p-1">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            id={`tab-${t.key}`}
            aria-selected={tab === t.key}
            aria-controls={`panel-${t.key}`}
            onClick={() => select(t.key)}
            className={cn("relative flex-1 rounded-xl py-2.5 text-xs font-bold transition-colors", tab === t.key ? "text-on-brand" : "text-muted hover:text-fg")}
          >
            {tab === t.key && <motion.span layoutId="group-tab" className="absolute inset-0 rounded-xl bg-brand" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
            <span className="relative">{t.label}</span>
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          id={`panel-${tab}`}
          role="tabpanel"
          aria-labelledby={`tab-${tab}`}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18 }}
        >
          {tab === "members" && <MembersPanel detail={detail} initialFilter={initialFilter} />}
          {tab === "payments" && <PaymentsPanel detail={detail} onCollect={canRecord && group.status === "Active" ? collect : undefined} />}
          {tab === "auctions" && <AuctionsPanel detail={detail} canManage={canManageAuctions} today={today} />}
          {tab === "info" && <InfoPanel detail={detail} canViewReports={canViewReports} />}
        </motion.div>
      </AnimatePresence>

      <RecordPaymentSheet target={target} onClose={() => setTarget(null)} today={today} />
    </div>
  );
}

const FILTERS: { key: "all" | PaymentStatus; label: string }[] = [
  { key: "all", label: "All" },
  { key: "overdue", label: "Overdue" },
  { key: "partial", label: "Partial" },
  { key: "due", label: "Due" },
  { key: "paid", label: "Paid" },
];

function MembersPanel({ detail, initialFilter }: { detail: GroupDetail; initialFilter?: string }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>(
    FILTERS.find((f) => f.key === initialFilter && detail.members.some((m) => m.status === f.key))?.key ?? "all",
  );
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: detail.members.length };
    for (const m of detail.members) c[m.status] = (c[m.status] ?? 0) + 1;
    return c;
  }, [detail.members]);

  if (detail.members.length === 0) {
    return <EmptyState icon={UsersRound} title="No members yet" description="Add people to this group to start collecting." />;
  }
  const shown = filter === "all" ? detail.members : detail.members.filter((m) => m.status === filter);

  return (
    <div className="space-y-3">
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {FILTERS.filter((f) => f.key === "all" || counts[f.key]).map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            aria-pressed={filter === f.key}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition",
              filter === f.key ? "border-transparent bg-fg text-bg" : "border-line text-muted hover:text-fg",
            )}
          >
            {f.label} <span className="tabular opacity-70">{counts[f.key] ?? 0}</span>
          </button>
        ))}
      </div>
      <Card className="px-3 py-1">
        <ul className="divide-y divide-line">
          {shown.map((m) => (
            <MemberItem key={m.membershipId} member={m} />
          ))}
        </ul>
      </Card>
    </div>
  );
}

function MemberItem({ member: m }: { member: MemberRow }) {
  const label =
    m.status === "overdue" ? `${m.daysOverdue}d overdue` : m.status === "due" ? "In grace" : m.status === "upcoming" ? "Not due" : undefined;
  return (
    <li className="flex items-center gap-2 py-1.5">
      <Link
        href={`/customers/${m.customerId}`}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-1 py-1.5 transition hover:bg-fg/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="relative shrink-0">
          <UserAvatar name={m.name} />
          <span className="tabular absolute -bottom-1 -right-1 rounded-md bg-elev px-1 text-[10px] font-bold ring-1 ring-line">#{m.ticketNo}</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 truncate text-sm font-bold">
            {m.name}
            {m.hasWon && <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-label="Won an auction" />}
          </p>
          <p className="truncate text-xs text-muted">
            {formatPhone(m.phone)}
            {m.area && ` · ${m.area}`}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className={cn("tabular text-sm font-extrabold", m.outstanding > 0 ? "text-fg" : "text-paid")}>
            {m.outstanding > 0 ? formatINR(m.outstanding) : "✓"}
          </span>
          <StatusBadge status={m.status} label={label} />
        </div>
      </Link>
      <a href={`tel:${m.phone}`} aria-label={`Call ${m.name}`} className={cn(buttonVariants({ variant: "glass", size: "icon" }), "h-10 w-10 shrink-0 rounded-xl")}>
        <Phone className="h-4 w-4 text-paid" />
      </a>
    </li>
  );
}

function PaymentsPanel({ detail, onCollect }: { detail: GroupDetail; onCollect?: (m: MemberRow) => void }) {
  if (detail.members.length === 0) {
    return <EmptyState icon={UsersRound} title="No members yet" description="The payment grid appears once people join." />;
  }
  return (
    <div className="space-y-3">
      <GridLegend />
      <PaymentGrid members={detail.members} months={detail.months} currentMonth={detail.summary.currentMonth} onCellTap={onCollect} />
      <p className="px-1 text-xs text-muted">
        Scroll sideways for later months.
        {onCollect && " Tap any square in a member's row to record their payment."}
      </p>
    </div>
  );
}

function AuctionsPanel({ detail, canManage, today }: { detail: GroupDetail; canManage: boolean; today: string }) {
  const { group, auctions, summary } = detail;
  const auctionGroup = useMemo(() => toAuctionGroup(detail), [detail]);
  const labels = useMemo(() => monthOptions(auctionGroup.schedule), [auctionGroup]);
  // Kept apart so the sheet doesn't flip from "edit" to "enter" while it slides away.
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<AuctionEntry | null>(null);
  const open = (entry: AuctionEntry | null) => {
    setEditing(entry);
    setSheetOpen(true);
  };

  const next = nextAuctionMonth(auctionGroup, today);
  const canEnter = canManage && group.status === "Active" && canEnterAuction(auctionGroup, today);
  // Nudge only for months that have started; next month can still be entered early from the header.
  const due = canEnter && next !== null && next <= summary.currentMonth;
  const yetToWin = eligibleWinners(auctionGroup).length;
  const byMonth = new Map(auctions.map((a) => [a.monthNo, a]));
  const labelOf = (no: number) => labels[no - 1]?.label ?? `Month ${no}`;

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-muted">Auctions held</p>
            <p className="tabular text-2xl font-extrabold">
              {auctions.length}
              <span className="text-sm font-semibold text-muted"> / {group.durationMonths} months</span>
            </p>
          </div>
          <p className="text-right text-xs text-muted">
            <b className="tabular text-sm text-fg">{yetToWin}</b> of {detail.members.length} members
            <br />
            yet to win
          </p>
        </div>
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Auction months">
          {labels.map((m) => {
            const a = byMonth.get(m.no);
            const missing = !a && m.no <= summary.currentMonth;
            return (
              <li
                key={m.no}
                title={a ? `${m.label} · ${a.winnerName}` : m.label}
                aria-label={a ? `${m.label}: won by ${a.winnerName}` : `${m.label}: ${missing ? "no result yet" : "upcoming"}`}
                className={cn(
                  "h-3.5 w-3.5 rounded-[5px]",
                  a ? "bg-gradient-to-br from-amber-400 to-orange-500" : missing ? "bg-fg/20" : "bg-fg/[0.07]",
                  !a && m.no === summary.currentMonth && "ring-2 ring-brand-2 ring-offset-2 ring-offset-elev",
                )}
              />
            );
          })}
        </ul>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[4px] bg-gradient-to-br from-amber-400 to-orange-500" /> Held
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[4px] bg-fg/20" /> No result yet
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[4px] bg-fg/[0.07]" /> Upcoming
          </span>
        </div>
      </Card>

      {due && (
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => open(null)}
          className="flex w-full items-center gap-3 rounded-3xl bg-gradient-to-r from-amber-400 to-orange-500 p-4 text-left text-white shadow-lg shadow-amber-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/20">
            <Gavel className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-extrabold">Enter Month {next} result</span>
            <span className="block text-xs text-white/85">Pick the winner, discount and prize</span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0" />
        </motion.button>
      )}

      {canEnter && !due && next !== null && (
        <p className="rounded-2xl bg-paid-bg px-3 py-2 text-xs font-semibold text-paid">
          This month&apos;s result is in. Next auction: {labelOf(next)}.
        </p>
      )}

      {auctions.length === 0 ? (
        <EmptyState
          icon={Gavel}
          title="No auctions yet"
          description={canManage ? "Enter each month's winner after the auction." : "Each month's winner will show here."}
        />
      ) : (
        <ol className="relative space-y-3 border-l-2 border-line pl-5">
          {auctions.map((a) => (
            <motion.li key={a.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="relative">
              <span className="absolute -left-[1.85rem] top-4 grid h-5 w-5 place-items-center rounded-full bg-gradient-to-br from-amber-400 to-orange-500 ring-4 ring-bg">
                <Trophy className="h-3 w-3 text-white" />
              </span>
              <Card className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-brand-2">{labelOf(a.monthNo)}</p>
                    {a.winnerCustomerId ? (
                      <Link href={`/customers/${a.winnerCustomerId}`} className="mt-1 block truncate text-[15px] font-bold hover:underline">
                        {a.winnerName}
                      </Link>
                    ) : (
                      <p className="mt-1 truncate text-[15px] font-bold">{a.winnerName}</p>
                    )}
                    <p className="tabular text-xs text-muted">
                      Ticket #{a.ticketNo} · {formatDate(a.auctionDate)}
                    </p>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => open(a)}
                      aria-label={`Edit Month ${a.monthNo} result`}
                      className={cn(buttonVariants({ variant: "glass", size: "icon" }), "h-9 w-9 rounded-xl")}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-fg/[0.04] p-2">
                    <dt className="text-muted">Discount (bid)</dt>
                    <dd className="tabular text-sm font-bold">{formatINR(a.bidDiscount)}</dd>
                  </div>
                  <div className="rounded-xl bg-paid-bg p-2">
                    <dt className="text-muted">Prize paid</dt>
                    <dd className="tabular text-sm font-bold text-paid">{formatINR(a.prizeAmountPaid)}</dd>
                  </div>
                  <div className="rounded-xl bg-fg/[0.04] p-2">
                    <dt className="text-muted">Commission</dt>
                    <dd className="tabular text-sm font-bold">{formatINR(a.commission)}</dd>
                  </div>
                  <div className="rounded-xl bg-fg/[0.04] p-2">
                    <dt className="text-muted">Dividend each</dt>
                    <dd className="tabular text-sm font-bold">{formatINR(a.dividend)}</dd>
                  </div>
                </dl>
                {a.notes && <p className="mt-2 whitespace-pre-line rounded-xl bg-fg/[0.04] px-3 py-2 text-xs text-muted">{a.notes}</p>}
                {a.enteredBy && <p className="mt-2 text-[11px] text-muted">Entered by {a.enteredBy}</p>}
              </Card>
            </motion.li>
          ))}
        </ol>
      )}

      {canManage && <AuctionSheet group={auctionGroup} editing={editing} open={sheetOpen} onClose={() => setSheetOpen(false)} today={today} />}
    </div>
  );
}

function InfoPanel({ detail, canViewReports }: { detail: GroupDetail; canViewReports: boolean }) {
  const { group, months } = detail;
  const rows: [string, string][] = [
    ["Chit value", formatINR(group.chitValue)],
    ["Monthly installment", formatINR(group.monthlyInstallment)],
    ["Collection per month", formatINR(group.monthlyInstallment * detail.members.length)],
    ["Foreman's commission", `${group.commissionPercent}% · ${formatINR(Math.round((group.chitValue * group.commissionPercent) / 100))} per auction`],
    ["Members", `${detail.members.length} of ${group.memberLimit}`],
    ["Duration", `${group.durationMonths} months`],
    ["Start date", formatDate(group.startDate)],
    ["Last installment", months.length ? formatMonthYear(months[months.length - 1]!.due) : "—"],
    ["Due", `${ordinal(group.dueDay)} of every month`],
    ["Grace period", `${group.graceDays} day${group.graceDays === 1 ? "" : "s"}`],
    ["Status", group.status],
  ];
  return (
    <div className="space-y-3">
      {canViewReports && (
        <Link href={`/reports/collection?group=${group.id}`} className={cn(buttonVariants({ variant: "glass" }), "w-full")}>
          <BarChart3 className="h-4 w-4 text-brand-2" /> Collection report · Excel / PDF
        </Link>
      )}
      <Card className="divide-y divide-line p-0">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
            <span className="text-muted">{label}</span>
            <span className="tabular text-right font-bold">{value}</span>
          </div>
        ))}
      </Card>
    </div>
  );
}
