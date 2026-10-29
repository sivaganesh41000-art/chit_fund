import { Phone } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PendingDue } from "@/types";
import { UserAvatar } from "./user-avatar";

export function PendingRow({ due }: { due: PendingDue }) {
  const label =
    due.status === "overdue" ? `${due.daysOverdue}d overdue` : due.status === "partial" ? "Partial" : "In grace";

  return (
    <li className="flex items-center gap-2 py-1.5">
      <Link
        href={`/customers/${due.customerId}`}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-1 py-1.5 transition hover:bg-fg/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <UserAvatar name={due.customerName} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">{due.customerName}</p>
          <p className="truncate text-xs text-muted">
            {due.groupName} · #{due.ticketNo}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="tabular text-sm font-extrabold">{formatINR(due.amount)}</span>
          <StatusBadge status={due.status} label={label} />
        </div>
      </Link>
      <a
        href={`tel:${due.phone}`}
        aria-label={`Call ${due.customerName}`}
        className={cn(buttonVariants({ variant: "glass", size: "icon" }), "h-10 w-10 shrink-0 rounded-xl")}
      >
        <Phone className="h-4 w-4 text-paid" />
      </a>
    </li>
  );
}
