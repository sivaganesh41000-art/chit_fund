import { formatDate } from "@/lib/format";
import type { MemberRow } from "@/lib/services/groups";
import { cn } from "@/lib/utils";
import type { PaymentStatus } from "@/types";

const cellClass: Record<PaymentStatus, string> = {
  paid: "bg-paid",
  partial: "bg-partial",
  overdue: "bg-overdue",
  due: "bg-indigo-500",
  upcoming: "bg-fg/10",
};

export const GRID_LEGEND: { status: PaymentStatus; label: string }[] = [
  { status: "paid", label: "Paid" },
  { status: "partial", label: "Partial" },
  { status: "due", label: "Due (in grace)" },
  { status: "overdue", label: "Overdue" },
  { status: "upcoming", label: "Not due yet" },
];

const statusWord: Record<PaymentStatus, string> = {
  paid: "paid",
  partial: "part-paid",
  overdue: "overdue",
  due: "due, in grace period",
  upcoming: "not due yet",
};

/**
 * Members × months grid. The member column stays pinned while the months scroll
 * sideways; the current month is highlighted.
 */
export function PaymentGrid({
  members,
  months,
  currentMonth,
  onCellTap,
}: {
  members: MemberRow[];
  months: { no: number; label: string; due: string }[];
  currentMonth: number;
  /** When set, every cell is a button that starts a payment for that member. */
  onCellTap?: (member: MemberRow) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-3xl border border-line bg-elev/60">
      <table className="border-separate border-spacing-0 text-xs">
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 z-10 bg-elev px-3 py-2 text-left font-bold text-muted">
              Member
            </th>
            {months.map((m) => (
              <th
                key={m.no}
                scope="col"
                className={cn("px-1 py-2 text-center font-bold", m.no === currentMonth ? "text-brand-2" : "text-muted")}
                title={`Month ${m.no} · due ${formatDate(m.due)}`}
              >
                <span className="tabular block">{m.no}</span>
                <span className="block text-[9px] font-semibold opacity-70">{m.label}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {members.map((member) => (
            <tr key={member.membershipId}>
              <th scope="row" className="sticky left-0 z-10 max-w-36 border-t border-line bg-elev px-3 py-1.5 text-left font-semibold">
                <span className="tabular mr-1.5 text-muted">#{member.ticketNo}</span>
                <span className="inline-block max-w-24 truncate align-bottom">{member.name}</span>
              </th>
              {member.cells.map((status, i) => {
                const month = months[i]!;
                const label = `${member.name}, month ${month.no}: ${statusWord[status]}`;
                const cell = cn("mx-auto block h-6 w-6 rounded-md", cellClass[status]);
                return (
                  <td key={month.no} className={cn("border-t border-line px-1 py-1.5", month.no === currentMonth && "bg-brand-2/[0.08]")}>
                    {onCellTap ? (
                      <button
                        type="button"
                        onClick={() => onCellTap(member)}
                        aria-label={`${label}. Record a payment`}
                        title={`Month ${month.no} (${month.label}): ${statusWord[status]} — tap to record a payment`}
                        className={cn(cell, "transition hover:scale-110 hover:ring-2 hover:ring-brand-2/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95")}
                      />
                    ) : (
                      <span role="img" aria-label={label} title={`Month ${month.no} (${month.label}): ${statusWord[status]}`} className={cell} />
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function GridLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2 px-1 text-xs text-muted">
      {GRID_LEGEND.map(({ status, label }) => (
        <li key={status} className="flex items-center gap-1.5">
          <span className={cn("h-3 w-3 rounded", cellClass[status])} aria-hidden />
          {label}
        </li>
      ))}
    </ul>
  );
}
