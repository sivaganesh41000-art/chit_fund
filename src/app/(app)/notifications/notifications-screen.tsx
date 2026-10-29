"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Bell, BellRing, ChevronRight, FlaskConical, Mail, Settings2, TriangleAlert, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import type { NotificationEntry, NotificationType } from "@/lib/db/types";
import { addDays, todayISO } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { DAILY_CHECK_TIME } from "@/lib/rules";
import { cn } from "@/lib/utils";
import { markAllReadAction } from "./actions";

const TYPE: Record<NotificationType, { icon: LucideIcon; tint: string; label: string }> = {
  OwnerDigest: { icon: TriangleAlert, tint: "from-rose-500 to-orange-500", label: "Overdue alert" },
  CustomerReminder: { icon: Mail, tint: "from-teal-500 to-emerald-500", label: "Customer reminder" },
  Test: { icon: FlaskConical, tint: "from-indigo-500 to-violet-500", label: "Test email" },
};

const STATUS: Record<NotificationEntry["status"], { label: string; className: string }> = {
  Sent: { label: "Emailed", className: "bg-paid-bg text-paid" },
  Skipped: { label: "In app only", className: "bg-fg/[0.06] text-muted" },
  Failed: { label: "Email failed", className: "bg-overdue-bg text-overdue" },
};

const time = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

function dayLabel(day: string, today: string) {
  if (day === today) return "Today";
  if (day === addDays(today, -1)) return "Yesterday";
  return formatDate(day);
}

function linkFor(e: NotificationEntry) {
  if (e.type === "OwnerDigest" && e.groupId) return `/groups/${e.groupId}?tab=members&filter=overdue`;
  if (e.type === "CustomerReminder" && e.customerId) return `/customers/${e.customerId}`;
  return null;
}

/**
 * The bell's screen: overdue alerts from the daily check, old customer reminders and test
 * emails, newest first, filterable by group. Opening it marks everything as read; the
 * entries that were new stay highlighted until you leave.
 */
export function NotificationsScreen({
  entries,
  groupNames,
  canConfigure,
  initialGroup,
}: {
  entries: NotificationEntry[];
  groupNames: Record<string, string>;
  canConfigure: boolean;
  initialGroup?: string;
}) {
  const [fresh] = useState(() => new Set(entries.filter((e) => !e.read).map((e) => e.id)));
  const [group, setGroup] = useState(initialGroup && groupNames[initialGroup] ? initialGroup : "all");
  const [, startTransition] = useTransition();

  useEffect(() => {
    if (fresh.size > 0) startTransition(() => void markAllReadAction());
  }, [fresh]);

  const chips = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of entries) if (e.groupId && groupNames[e.groupId]) counts.set(e.groupId, (counts.get(e.groupId) ?? 0) + 1);
    return [...counts].map(([id, count]) => ({ id, count, name: groupNames[id]! })).sort((a, b) => a.name.localeCompare(b.name));
  }, [entries, groupNames]);

  const today = todayISO();
  const days = useMemo(() => {
    const shown = group === "all" ? entries : entries.filter((e) => e.groupId === group);
    const byDay = new Map<string, NotificationEntry[]>();
    for (const e of shown) {
      const day = e.sentAt ? todayISO(new Date(e.sentAt)) : today;
      byDay.set(day, [...(byDay.get(day) ?? []), e]);
    }
    return [...byDay];
  }, [entries, group, today]);

  const selectGroup = (id: string) => {
    setGroup(id);
    window.history.replaceState(null, "", id === "all" ? "/notifications" : `/notifications?group=${id}`);
  };

  return (
    <div className="space-y-5">
      <Card className="relative overflow-hidden p-5">
        <div className="absolute -right-8 -top-10 h-32 w-32 rounded-full bg-brand opacity-20 blur-2xl" aria-hidden />
        <div className="relative flex items-center gap-4">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-brand text-white shadow-lg shadow-violet-500/30">
            {fresh.size > 0 ? <BellRing className="h-7 w-7" /> : <Bell className="h-7 w-7" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-extrabold tracking-tight">{fresh.size > 0 ? `${fresh.size} new` : "All caught up"}</p>
            <p className="text-xs text-muted">Overdue check runs every day at {DAILY_CHECK_TIME}</p>
          </div>
          {canConfigure && (
            <Link href="/more/notifications" aria-label="Notification settings" className={cn(buttonVariants({ variant: "glass", size: "icon" }), "rounded-xl")}>
              <Settings2 className="h-5 w-5" />
            </Link>
          )}
        </div>
      </Card>

      {chips.length > 0 && (
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Filter by group">
          {[{ id: "all", name: "All groups", count: entries.length }, ...chips].map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => selectGroup(c.id)}
              aria-pressed={group === c.id}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition",
                group === c.id ? "border-transparent bg-fg text-bg" : "border-line text-muted hover:text-fg",
              )}
            >
              {c.name} <span className="tabular opacity-70">{c.count}</span>
            </button>
          ))}
        </div>
      )}

      {days.length === 0 ? (
        <EmptyState
          icon={Bell}
          title={entries.length === 0 ? "No notifications yet" : "Nothing for this group"}
          description={`Overdue alerts appear here after the daily check at ${DAILY_CHECK_TIME}.`}
        />
      ) : (
        <AnimatePresence initial={false} mode="popLayout">
          {days.map(([day, items]) => (
            <motion.section key={`${group}-${day}`} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <h2 className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-muted">{dayLabel(day, today)}</h2>
              <Card className="px-2 py-1">
                <ul className="divide-y divide-line">
                  {items.map((e) => (
                    <NotificationItem key={e.id} entry={e} isNew={fresh.has(e.id)} groupName={e.groupId ? groupNames[e.groupId] : undefined} />
                  ))}
                </ul>
              </Card>
            </motion.section>
          ))}
        </AnimatePresence>
      )}
    </div>
  );
}

function NotificationItem({ entry: e, isNew, groupName }: { entry: NotificationEntry; isNew: boolean; groupName?: string }) {
  const type = TYPE[e.type];
  const status = STATUS[e.status];
  const href = linkFor(e);
  const body = (
    <>
      <span className={cn("relative grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-md", type.tint)}>
        <type.icon className="h-5 w-5" />
        {isNew && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-brand-2 ring-2 ring-elev" aria-label="New" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block text-sm leading-snug", isNew ? "font-extrabold" : "font-bold")}>{e.subject}</span>
        {e.detail && <span className="mt-0.5 line-clamp-3 block whitespace-pre-line text-xs text-muted">{e.detail}</span>}
        <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
          <span className={cn("rounded-full px-2 py-0.5 font-bold", status.className)}>{status.label}</span>
          <span>{type.label}</span>
          {groupName && e.type !== "OwnerDigest" && <span>· {groupName}</span>}
          {e.sentAt && <span>· {time.format(new Date(e.sentAt))}</span>}
        </span>
      </span>
      {href && <ChevronRight className="mt-2.5 h-4 w-4 shrink-0 text-muted" />}
    </>
  );
  const className = cn("flex items-start gap-3 rounded-2xl px-2 py-3", isNew && "bg-brand-2/[0.06]");
  return (
    <li>
      {href ? (
        <Link href={href} className={cn(className, "transition hover:bg-fg/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}>
          {body}
        </Link>
      ) : (
        <div className={className}>{body}</div>
      )}
    </li>
  );
}
