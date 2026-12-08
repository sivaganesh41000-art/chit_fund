import { monthRangeLabel } from "@/lib/dues";
import { formatDate, formatINR, formatPhone } from "@/lib/format";
import { BUSINESS_NAME, type ReceiptData } from "@/lib/receipt";
import { cn } from "@/lib/utils";

/** On-screen / printable receipt. Mirrors the shared image. */
export function ReceiptCard({ receipt: r, className }: { receipt: ReceiptData; className?: string }) {
  const rows: [string, string][] = [
    ["Date", formatDate(r.paidOn)],
    ["Name", r.customerName],
    ["Mobile", formatPhone(r.customerPhone)],
    ["Group", r.groupName],
    ["Ticket", `#${r.ticketNo}`],
    ["For", monthRangeLabel(r.monthNo, r.monthTo)],
  ];
  if (r.recordedBy) rows.push(["Received by", r.recordedBy]);

  return (
    <article className={cn("receipt overflow-hidden rounded-[1.75rem] border border-line bg-elev shadow-soft", className)}>
      <header className="relative overflow-hidden bg-brand px-5 pb-14 pt-5 text-white print:pb-6">
        <div className="absolute -right-10 -top-12 h-36 w-36 rounded-full bg-white/10" aria-hidden />
        <p className="relative text-lg font-extrabold">{BUSINESS_NAME}</p>
        <p className="relative flex justify-between text-sm text-white/85">
          <span>Payment receipt</span>
          <span className="tabular">{r.receiptNo}</span>
        </p>
      </header>
      <div className="relative mx-4 -mt-10 rounded-3xl bg-white p-4 text-center text-[#0e1124] shadow-lg print:mt-4 print:shadow-none">
        <p className="text-xs font-semibold text-[#5d6280]">Amount received</p>
        <p className="tabular text-4xl font-extrabold tracking-tight">{formatINR(r.amount)}</p>
        <p className="text-xs font-bold text-[#047857]">
          {r.mode}
          {r.reference && ` · ref ${r.reference}`}
        </p>
      </div>
      <dl className="divide-y divide-line px-5 py-3 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-2.5">
            <dt className="text-muted">{label}</dt>
            <dd className="tabular truncate text-right font-bold">{value}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 py-2.5">
          <dt className="text-muted">Balance due now</dt>
          <dd className={cn("tabular text-right font-extrabold", r.balanceDue > 0 ? "text-overdue" : "text-paid")}>
            {r.balanceDue > 0 ? formatINR(r.balanceDue) : "₹0 · fully paid"}
          </dd>
        </div>
      </dl>
    </article>
  );
}
