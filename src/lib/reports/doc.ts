import { formatDate, formatINR, formatNumber } from "@/lib/format";

/**
 * A report as plain data: what the screen shows and what the Excel and PDF exports
 * contain. Built on the server, passed to the browser, written to a file there.
 * Values stay raw (numbers, "YYYY-MM-DD" dates) so Excel gets real numbers and dates.
 */

export type CellValue = string | number | null | undefined;

/** money → ₹ with Indian grouping · int → whole number · date → DD-MM-YYYY · status → coloured label */
export type ColumnKind = "text" | "money" | "int" | "date" | "status";

export interface ReportColumn {
  key: string;
  label: string;
  kind?: ColumnKind;
  /** Rough width in characters (Excel column width; relative width in the PDF). */
  width?: number;
}

export type ReportRow = Record<string, CellValue> & {
  /** Where tapping the row goes on screen (never exported). */
  __href?: string;
};

export interface ReportTable {
  title: string;
  /** Excel sheet name (defaults to the title). */
  sheet?: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  /** Bold last row; keys match columns. */
  totals?: Record<string, CellValue>;
  emptyText?: string;
}

export interface ReportFact {
  label: string;
  value: CellValue;
  kind?: ColumnKind;
  /** Highlight on screen and in the PDF (e.g. overdue money). */
  tone?: "overdue" | "paid";
}

export interface ReportDoc {
  title: string;
  subtitle?: string;
  /** File name without extension, e.g. "Collection-Group-A-29-10-2026". */
  fileName: string;
  /** ISO timestamp. */
  generatedAt: string;
  landscape?: boolean;
  facts: ReportFact[];
  tables: ReportTable[];
}

const NUMERIC: ColumnKind[] = ["money", "int"];

export function isNumeric(kind: ColumnKind | undefined) {
  return NUMERIC.includes(kind ?? "text");
}

/** How a value reads on screen and in the PDF. */
export function formatCell(value: CellValue, kind: ColumnKind = "text"): string {
  if (value === null || value === undefined || value === "") return "";
  if (kind === "money" && typeof value === "number") return formatINR(value);
  if (kind === "int" && typeof value === "number") return formatNumber(value);
  if (kind === "date" && typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return formatDate(value.slice(0, 10));
  return String(value);
}

/** Status words used across reports, coloured the same way everywhere. */
export const STATUS_TONE: Record<string, "paid" | "partial" | "overdue" | "due" | "muted"> = {
  Paid: "paid",
  Partial: "partial",
  Overdue: "overdue",
  Due: "due",
  "Not due": "muted",
  Won: "paid",
};

/** "Group A / Oct 2026" → "Group-A-Oct-2026" (safe on Android, Windows and in WhatsApp). */
export function fileSlug(...parts: string[]) {
  return parts
    .join("-")
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80);
}
