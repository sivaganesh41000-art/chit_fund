"use client";

import Link from "next/link";
import { useState } from "react";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CalendarDay } from "@/types";

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const AGE_BOXES = [
  { label: "1 day", tone: "bg-partial-bg text-partial" },
  { label: "2 days", tone: "bg-orange-500/15 text-orange-600 dark:text-orange-300" },
  { label: "3–4 days", tone: "bg-overdue-bg text-overdue" },
  { label: "5+ days", tone: "bg-overdue-bg text-overdue ring-2 ring-overdue/40" },
];

/** A calendar of installment due days for this month, plus how late people are. */
export function MonthWall({
  today,
  calendar,
  ageing,
}: {
  today: string;
  calendar: CalendarDay[];
  ageing: [number, number, number, number];
}) {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const todayNo = Number(today.slice(8, 10));
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const offset = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7; // Monday first
  const monthName = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );

  const byDay = new Map(calendar.map((c) => [c.day, c]));
  const firstDue = calendar.find((c) => c.day >= todayNo)?.day ?? calendar[0]?.day ?? todayNo;
  const [selected, setSelected] = useState(byDay.has(todayNo) ? todayNo : firstDue);
  const entry = byDay.get(selected);

  return (
    <div>
      <div className="rounded-3xl bg-elev p-4 shadow-soft">
        <p className="font-display mb-3 text-lg font-bold">{monthName}</p>
        <div className="grid grid-cols-7 gap-1.5 text-center">
          {WEEKDAYS.map((d, i) => (
            <span key={i} className="text-[11px] font-bold text-muted">
              {d}
            </span>
          ))}
          {Array.from({ length: offset }, (_, i) => (
            <span key={`b${i}`} />
          ))}
          {Array.from({ length: days }, (_, i) => {
            const day = i + 1;
            const due = byDay.get(day);
            const isToday = day === todayNo;
            return (
              <button
                key={day}
                type="button"
                onClick={() => setSelected(day)}
                aria-label={`${day} ${monthName}${due ? `, ${due.groups.length} group due` : ""}`}
                aria-pressed={selected === day}
                className={cn(
                  "flex aspect-square flex-col items-center justify-center rounded-xl text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isToday ? "bg-brand text-white" : "bg-fg/[0.04]",
                  selected === day && !isToday && "ring-2 ring-indigo-500",
                  day < todayNo && !due && !isToday && "opacity-40",
                )}
              >
                {day}
                <span className="mt-0.5 flex h-1.5 gap-0.5">
                  {due?.groups.map((g) => (
                    <i
                      key={g.id}
                      className={cn("h-1.5 w-1.5 rounded-full", g.unpaid > 0 ? "bg-overdue" : "bg-indigo-500", isToday && "bg-[var(--on-brand)]")}
                    />
                  ))}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 border-t border-line pt-3">
          <p className="text-sm font-bold">
            {entry ? `${selected} ${monthName.split(" ")[0]} · ${entry.groups.length === 1 ? "1 group due" : `${entry.groups.length} groups due`}` : `${selected} ${monthName.split(" ")[0]} · nothing due`}
          </p>
          {entry && (
            <ul className="mt-2 space-y-1.5">
              {entry.groups.map((g) => (
                <li key={g.id}>
                  <Link
                    href={`/groups/${g.id}`}
                    className="flex items-center justify-between gap-3 rounded-xl bg-fg/[0.04] px-3 py-2.5 text-sm transition hover:bg-fg/[0.07]"
                  >
                    <span className="min-w-0 truncate font-semibold">{g.name}</span>
                    <span className={cn("tabular shrink-0 text-xs font-bold", g.unpaid > 0 ? "text-overdue" : "text-paid")}>
                      {g.unpaid > 0 ? `${g.unpaid} unpaid · ${formatINR(g.amount)}` : "All paid"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <p className="mb-2 mt-5 px-1 text-sm font-bold">How late are people</p>
      <div className="grid grid-cols-4 gap-2">
        {AGE_BOXES.map((box, i) => (
          <div key={box.label} className={cn("rounded-2xl px-1 py-3 text-center", box.tone)}>
            <p className="font-display text-2xl font-bold leading-none">{ageing[i]}</p>
            <p className="mt-1.5 text-[10.5px] font-bold">{box.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
