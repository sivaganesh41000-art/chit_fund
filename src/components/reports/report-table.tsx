"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { formatCell, isNumeric, STATUS_TONE, type CellValue, type ReportColumn, type ReportTable } from "@/lib/reports/doc";
import { cn } from "@/lib/utils";

const PAGE = 50;

const TONE_CLASS: Record<string, string> = {
  paid: "bg-paid-bg text-paid",
  partial: "bg-partial-bg text-partial",
  overdue: "bg-overdue-bg text-overdue",
  due: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300",
  muted: "bg-upcoming-bg text-upcoming",
};

function Cell({ column, value, bold }: { column: ReportColumn; value: CellValue; bold?: boolean }) {
  const text = formatCell(value, column.kind);
  if (column.kind === "status" && text) {
    return <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", TONE_CLASS[STATUS_TONE[text] ?? "muted"])}>{text}</span>;
  }
  return <span className={cn(bold && "font-extrabold")}>{text || (bold ? "" : "—")}</span>;
}

/**
 * A report table on screen: scrolls sideways on a phone with the first column pinned,
 * numbers right-aligned, 50 rows at a time. Rows with a link open the customer/group.
 */
export function ReportTableView({ table }: { table: ReportTable }) {
  const [shown, setShown] = useState(PAGE);
  const rows = table.rows.slice(0, shown);
  const align = (c: ReportColumn) => (isNumeric(c.kind) ? "text-right" : "text-left");

  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between px-1">
        <h2 className="text-base font-bold tracking-tight">{table.title}</h2>
        <span className="text-xs text-muted">{table.rows.length} {table.rows.length === 1 ? "row" : "rows"}</span>
      </div>
      <Card className="overflow-hidden p-0">
        {table.rows.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted">{table.emptyText ?? "Nothing to show"}</p>
        ) : (
          <div className="no-scrollbar overflow-x-auto">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-line bg-brand-2/10">
                  {table.columns.map((c, i) => (
                    <th
                      key={c.key}
                      scope="col"
                      className={cn(
                        "whitespace-nowrap px-3 py-2.5 text-[11px] font-bold uppercase tracking-wide text-muted",
                        align(c),
                        i === 0 && "sticky left-0 z-10 bg-elev",
                      )}
                    >
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((row, r) => (
                  <tr key={r} className={cn("tabular", row.__href && "transition hover:bg-fg/[0.04]")}>
                    {table.columns.map((c, i) => (
                      <td key={c.key} className={cn("whitespace-nowrap px-3 py-2.5", align(c), i === 0 && "sticky left-0 z-10 bg-elev font-semibold")}>
                        {i === 0 && row.__href ? (
                          <Link href={row.__href} className="inline-flex items-center gap-1 text-brand-2 underline-offset-2 hover:underline">
                            <Cell column={c} value={row[c.key]} />
                            <ChevronRight className="h-3.5 w-3.5 opacity-60" />
                          </Link>
                        ) : (
                          <Cell column={c} value={row[c.key]} />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              {table.totals && shown >= table.rows.length && (
                <tfoot>
                  <tr className="tabular border-t-2 border-brand-2/50">
                    {table.columns.map((c, i) => (
                      <td key={c.key} className={cn("whitespace-nowrap px-3 py-2.5", align(c), i === 0 && "sticky left-0 z-10 bg-elev")}>
                        <Cell column={c} value={table.totals![c.key]} bold />
                      </td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
        {shown < table.rows.length && (
          <button
            type="button"
            onClick={() => setShown((n) => n + PAGE * 2)}
            className="w-full border-t border-line py-3 text-sm font-bold text-brand-2 transition hover:bg-fg/[0.04]"
          >
            Show more ({table.rows.length - shown} left)
          </button>
        )}
      </Card>
    </section>
  );
}
