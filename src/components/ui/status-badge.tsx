import { cn } from "@/lib/utils";
import type { PaymentStatus } from "@/types";

const styles: Record<PaymentStatus, string> = {
  paid: "bg-paid-bg text-paid",
  due: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300",
  partial: "bg-partial-bg text-partial",
  overdue: "bg-overdue-bg text-overdue",
  upcoming: "bg-upcoming-bg text-upcoming",
};

const labels: Record<PaymentStatus, string> = {
  paid: "Paid",
  due: "Due",
  partial: "Partial",
  overdue: "Overdue",
  upcoming: "Not due",
};

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: PaymentStatus;
  label?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold",
        styles[status],
        className,
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
      {label ?? labels[status]}
    </span>
  );
}
