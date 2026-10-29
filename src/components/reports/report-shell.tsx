import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { formatCell, type ReportDoc } from "@/lib/reports/doc";
import type { GroupChip } from "@/lib/services/reports";
import { cn } from "@/lib/utils";
import { ExportBar } from "./export-bar";
import { ReportTableView } from "./report-table";

/**
 * Every report screen: a coloured header with the export buttons, the key figures,
 * then any report-specific extras and the tables (the same ones the files contain).
 */
export function ReportShell({
  doc,
  icon: Icon,
  tint,
  filters,
  children,
}: {
  doc: ReportDoc;
  icon: LucideIcon;
  /** Tailwind gradient stops, e.g. "from-emerald-500 to-teal-500". */
  tint: string;
  filters?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-5">
      <section className={cn("relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br p-5 text-white shadow-xl", tint)}>
        <div className="absolute -right-10 -top-12 h-40 w-40 rounded-full border-[16px] border-white/15" aria-hidden />
        <Icon className="absolute bottom-16 right-4 h-16 w-16 rotate-12 text-white/15" aria-hidden />
        <h2 className="relative text-xl font-extrabold leading-tight tracking-tight">{doc.title}</h2>
        {doc.subtitle && <p className="relative mt-1 max-w-[19rem] text-[13px] text-white/85">{doc.subtitle}</p>}
        <ExportBar doc={doc} className="relative mt-4 [&>button]:border-white/25 [&>button]:bg-white/15 [&>button]:text-white [&>button:hover]:bg-white/25" />
      </section>

      {filters}

      {doc.facts.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          {doc.facts.map((f) => (
            <Card key={f.label} className="p-3.5">
              <p className="text-[11px] font-bold uppercase tracking-wide text-muted">{f.label}</p>
              <p
                className={cn(
                  "tabular mt-1 truncate text-lg font-extrabold tracking-tight",
                  f.tone === "overdue" && "text-overdue",
                  f.tone === "paid" && "text-paid",
                )}
              >
                {formatCell(f.value, f.kind) || "—"}
              </p>
            </Card>
          ))}
        </div>
      )}

      {children}

      {doc.tables.map((t) => (
        <ReportTableView key={t.title} table={t} />
      ))}
    </div>
  );
}

/** Horizontal chips that switch the report between "All" and one group (plain links). */
export function GroupFilter({
  groups,
  selected,
  hrefFor,
  allLabel = "All groups",
  showAll = true,
}: {
  groups: GroupChip[];
  selected?: string;
  hrefFor: (groupId?: string) => string;
  allLabel?: string;
  showAll?: boolean;
}) {
  if (groups.length === 0) return null;
  const chips = [...(showAll ? [{ id: undefined, name: allLabel, count: undefined, status: "Active" as const }] : []), ...groups];
  return (
    <nav className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" aria-label="Choose group">
      {chips.map((c) => {
        const active = c.id === selected;
        return (
          <Link
            key={c.id ?? "all"}
            href={hrefFor(c.id)}
            replace
            scroll={false}
            aria-current={active ? "page" : undefined}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition",
              active ? "border-transparent bg-fg text-bg" : "border-line text-muted hover:text-fg",
              c.status === "Completed" && !active && "opacity-70",
            )}
          >
            {c.name}
            {c.count !== undefined && <span className="tabular ml-1 opacity-70">{c.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
