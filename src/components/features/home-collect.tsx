"use client";

import { Check, HandCoins, Phone } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { RecordPaymentSheet } from "@/components/features/record-payment-sheet";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PendingDue, RecentPayment } from "@/types";
import { UserAvatar } from "./user-avatar";

function statusLabel(due: PendingDue) {
  return due.status === "overdue" ? `${due.daysOverdue} days late` : due.status === "partial" ? "Part paid" : "Due now";
}

/** One person at a time: collect, skip to the next, or call. */
export function NextPersonCard({ pending, today }: { pending: PendingDue[]; today: string }) {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);

  if (pending.length === 0) {
    return (
      <div className="rounded-3xl bg-paid-bg p-5 text-center">
        <p className="font-display text-xl font-bold text-paid">Everyone is paid up</p>
        <p className="mt-1 text-sm text-muted">Nobody is waiting to pay right now.</p>
      </div>
    );
  }

  const due = pending[index % pending.length];
  const buttons = "flex h-12 items-center justify-center gap-2 rounded-2xl text-sm font-bold transition active:scale-95";

  return (
    <div className="rounded-[1.75rem] bg-elev p-5 shadow-soft">
      <div className="flex items-center justify-between gap-3">
        <StatusBadge status={due.status} label={statusLabel(due)} />
        <span className="text-xs font-semibold text-muted">
          {(index % pending.length) + 1} of {pending.length}
        </span>
      </div>

      <Link href={`/customers/${due.customerId}`} className="mt-4 flex items-center gap-3">
        <UserAvatar name={due.customerName} className="h-12 w-12" />
        <div className="min-w-0">
          <p className="font-display truncate text-xl font-bold leading-tight">{due.customerName}</p>
          <p className="truncate text-sm text-muted">
            {due.groupName} · Ticket #{due.ticketNo}
          </p>
        </div>
      </Link>

      <p className="font-display tabular mt-4 text-[40px] font-bold leading-none">{formatINR(due.amount)}</p>
      <p className="mt-1 text-sm text-muted">still to collect</p>

      <div className="mt-5 grid grid-cols-3 gap-2">
        <a href={`tel:${due.phone}`} className={cn(buttons, "bg-fg/5 text-fg")}>
          <Phone className="h-4 w-4" /> Call
        </a>
        <button type="button" onClick={() => setIndex((i) => i + 1)} className={cn(buttons, "bg-fg/5 text-fg")}>
          Next
        </button>
        <button type="button" onClick={() => setOpen(true)} className={cn(buttons, "bg-[var(--brand-fill)] text-white")}>
          <HandCoins className="h-4 w-4" /> Collect
        </button>
      </div>

      <RecordPaymentSheet target={open ? due.target : null} onClose={() => setOpen(false)} today={today} />
    </div>
  );
}

/** Today as a route: people already paid are ticked, the rest each have a Collect button. */
export function RouteList({
  pending,
  paidToday,
  today,
  limit = 6,
}: {
  pending: PendingDue[];
  paidToday: RecentPayment[];
  today: string;
  limit?: number;
}) {
  const [active, setActive] = useState<PendingDue | null>(null);
  const shown = pending.slice(0, limit);
  const total = paidToday.length + pending.length;
  const percent = total > 0 ? Math.round((paidToday.length / total) * 100) : 100;

  return (
    <div>
      <div className="rounded-[1.25rem] bg-[var(--brand-fill)] p-4 text-white shadow-soft">
        <p className="text-sm font-semibold text-white/70">Collected today</p>
        <p className="font-display mt-1 text-[32px] font-bold leading-none">
          {paidToday.length} <span className="text-lg font-semibold text-white/70">of {total} people</span>
        </p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/20">
          <div className="h-full rounded-full bg-[#7fe0b4]" style={{ width: `${percent}%` }} />
        </div>
      </div>

      <ol className="relative mt-4 space-y-2.5 pl-6 before:absolute before:bottom-3 before:left-[7px] before:top-3 before:w-0.5 before:bg-line">
        {paidToday.slice(0, 3).map((p) => (
          <li key={p.id} className="relative">
            <span className="absolute -left-[23px] top-4 grid h-4 w-4 place-items-center rounded-full bg-[#7fe0b4] text-[#0f2a5c]">
              <Check className="h-3 w-3" strokeWidth={3} />
            </span>
            <div className="flex items-center gap-3 rounded-2xl bg-elev/60 px-3.5 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{p.customerName}</p>
                <p className="truncate text-xs text-muted">{p.groupName} · paid today</p>
              </div>
              <span className="tabular text-sm font-bold text-paid">{formatINR(p.amount)}</span>
            </div>
          </li>
        ))}

        {shown.map((due, i) => (
          <li key={due.id} className="relative">
            <span
              className={cn(
                "absolute -left-[23px] top-4 h-4 w-4 rounded-full border-[3px] bg-elev",
                i === 0 ? "border-fg ring-4 ring-fg/10" : "border-indigo-500",
              )}
            />
            <div className="rounded-2xl bg-elev px-3.5 py-3 shadow-soft">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-bold">{due.customerName}</p>
                <span className={cn("tabular shrink-0 text-sm font-bold", due.status === "overdue" && "text-overdue")}>
                  {formatINR(due.amount)}
                </span>
              </div>
              <p className="truncate text-xs text-muted">
                {due.groupName} · Ticket #{due.ticketNo} · {statusLabel(due)}
              </p>
              <div className="mt-2.5 flex gap-2">
                <a
                  href={`tel:${due.phone}`}
                  aria-label={`Call ${due.customerName}`}
                  className="flex h-10 w-12 items-center justify-center rounded-xl bg-fg/5 text-fg"
                >
                  <Phone className="h-4 w-4" />
                </a>
                <button
                  type="button"
                  onClick={() => setActive(due)}
                  className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--brand-fill)] text-sm font-bold text-white transition active:scale-95"
                >
                  <HandCoins className="h-4 w-4" /> Collect
                </button>
              </div>
            </div>
          </li>
        ))}
      </ol>

      {pending.length > limit && (
        <Link href="/payments" className="mt-3 block text-center text-sm font-semibold text-brand-2">
          See all {pending.length} pending
        </Link>
      )}

      <RecordPaymentSheet target={active?.target ?? null} onClose={() => setActive(null)} today={today} />
    </div>
  );
}
