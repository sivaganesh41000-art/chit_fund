import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { formatDateTime } from "@/lib/format";
import { BUSINESS_NAME } from "@/lib/receipt";
import { formatCell, isNumeric, STATUS_TONE, type CellValue, type ReportColumn, type ReportDoc, type ReportTable } from "./doc";

/**
 * Writes a ReportDoc as an A4 PDF: gradient title band, key figures, then each table
 * with its header repeated on every page and "Page X of Y" in the footer. Uses the
 * app's own font (Plus Jakarta Sans, which has the ₹ sign); the caller supplies the
 * font files so this runs the same in the browser and in tests.
 */

export interface PdfFonts {
  regular: Uint8Array | ArrayBuffer;
  bold: Uint8Array | ArrayBuffer;
}

const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);

const C = {
  ink: hex("#0e1124"),
  muted: hex("#6b7280"),
  line: hex("#e5e7eb"),
  zebra: hex("#f8f7fd"),
  head: hex("#ede9fe"),
  factBg: hex("#f4f3ff"),
  brand: hex("#7c3aed"),
  white: rgb(1, 1, 1),
};
const TONE: Record<string, RGB> = {
  paid: hex("#059669"),
  partial: hex("#d97706"),
  overdue: hex("#dc2626"),
  due: hex("#4f46e5"),
  muted: C.muted,
};
const GRADIENT = ["#6366f1", "#8b5cf6", "#ec4899"].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 34;
const FOOTER = 28;
const ROW_H = 17;
const HEAD_H = 20;
const CELL_PAD = 5;
const BODY_SIZE = 8;
const HEAD_SIZE = 7.5;

function clean(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

/** Shorten `text` with "…" until it fits `maxWidth`. */
function fit(text: string, font: PDFFont, size: number, maxWidth: number) {
  if (font.widthOfTextAtSize(text, size) <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (font.widthOfTextAtSize(`${text.slice(0, mid)}…`, size) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? `${text.slice(0, lo).trimEnd()}…` : "";
}

function roundedRect(page: PDFPage, x: number, top: number, w: number, h: number, r: number, color: RGB) {
  page.drawSvgPath(`M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`, {
    x,
    y: top,
    color,
    borderWidth: 0,
  });
}

const MIN_TEXT_WIDTH = 48;

/**
 * Column widths: each column's natural width (its widest cell). A narrow table gives
 * the spare space to its text columns; a wide one trims the widest text columns first
 * (long names and notes get "…"), so short ones like phone numbers stay whole.
 */
export function columnWidths(table: ReportTable, available: number, font: PDFFont, bold: PDFFont) {
  const natural = table.columns.map((c) => {
    let w = bold.widthOfTextAtSize(c.label, HEAD_SIZE);
    for (const row of table.rows) {
      w = Math.max(w, (c.kind === "status" ? bold : font).widthOfTextAtSize(clean(formatCell(row[c.key], c.kind)), BODY_SIZE));
    }
    if (table.totals) w = Math.max(w, bold.widthOfTextAtSize(clean(formatCell(table.totals[c.key], c.kind)), BODY_SIZE));
    // +2pt so rounding never trims a value that exactly fits.
    return Math.min(w + CELL_PAD * 2 + 2, isNumeric(c.kind) ? 120 : 200);
  });
  const total = natural.reduce((s, w) => s + w, 0);
  const flexible = table.columns.map((c) => !isNumeric(c.kind) && c.kind !== "date" && c.kind !== "status");
  if (total <= available) {
    // Spare room goes to the long text columns (names, notes), not "75%" or "Cash".
    const grows = natural.map((w, i) => flexible[i] && w > 70);
    const growTotal = natural.reduce((s, w, i) => s + (grows[i] ? w : 0), 0);
    if (growTotal === 0) return natural.map((w) => w + ((available - total) * w) / total);
    return natural.map((w, i) => (grows[i] ? w + ((available - total) * w) / growTotal : w));
  }
  // Too wide: lower a ceiling on the text columns until the excess is gone.
  const excess = total - available;
  const trimmed = (cap: number) => natural.reduce((s, w, i) => s + (flexible[i] ? Math.max(0, w - Math.max(cap, MIN_TEXT_WIDTH)) : 0), 0);
  let lo = MIN_TEXT_WIDTH;
  let hi = Math.max(...natural);
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (trimmed(mid) >= excess) lo = mid;
    else hi = mid;
  }
  const widths = natural.map((w, i) => (flexible[i] ? Math.min(w, Math.max(lo, MIN_TEXT_WIDTH)) : w));
  const sum = widths.reduce((s, w) => s + w, 0);
  // Still too wide (lots of number columns): shrink everything a little.
  return sum > available ? widths.map((w) => (w * available) / sum) : widths;
}

export async function buildPdf(doc: ReportDoc, fonts: PdfFonts): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(fonts.regular, { subset: true });
  const bold = await pdf.embedFont(fonts.bold, { subset: true });
  pdf.setTitle(doc.title);
  pdf.setAuthor(BUSINESS_NAME);
  pdf.setCreator("ChitFund Pro");
  pdf.setProducer("ChitFund Pro");
  pdf.setCreationDate(new Date(doc.generatedAt));

  const [W, H] = doc.landscape ? [A4[1], A4[0]] : A4;
  const contentW = W - MARGIN * 2;
  const bottom = MARGIN + FOOTER;
  let page!: PDFPage;
  let y = 0;

  const text = (t: string, x: number, baseline: number, size: number, f: PDFFont, color: RGB = C.ink, opacity = 1) =>
    page.drawText(t, { x, y: baseline, size, font: f, color, opacity });

  const newPage = () => {
    page = pdf.addPage([W, H]);
    // Continuation pages get a slim running title instead of the big band.
    text(fit(doc.title, bold, 9, contentW), MARGIN, H - MARGIN + 4, 9, bold, C.brand);
    page.drawLine({ start: { x: MARGIN, y: H - MARGIN - 4 }, end: { x: W - MARGIN, y: H - MARGIN - 4 }, thickness: 0.6, color: C.line });
    y = H - MARGIN - 18;
  };

  // ── Page 1: title band ──────────────────────────────────────────────
  page = pdf.addPage([W, H]);
  const bandH = doc.subtitle ? 96 : 82;
  const steps = 90;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const [a, b] = t < 0.5 ? [GRADIENT[0]!, GRADIENT[1]!] : [GRADIENT[1]!, GRADIENT[2]!];
    const k = t < 0.5 ? t * 2 : (t - 0.5) * 2;
    page.drawRectangle({
      x: (i * W) / steps,
      y: H - bandH,
      width: W / steps + 0.6,
      height: bandH,
      color: rgb(a[0]! + (b[0]! - a[0]!) * k, a[1]! + (b[1]! - a[1]!) * k, a[2]! + (b[2]! - a[2]!) * k),
    });
  }
  page.drawCircle({ x: W - 40, y: H - 6, size: 70, color: C.white, opacity: 0.1 });
  text(BUSINESS_NAME.toUpperCase(), MARGIN, H - 26, 8, bold, C.white, 0.85);
  const stamp = `Generated ${formatDateTime(doc.generatedAt)}`;
  text(stamp, W - MARGIN - font.widthOfTextAtSize(stamp, 8), H - 26, 8, font, C.white, 0.85);
  text(fit(doc.title, bold, 20, contentW), MARGIN, H - 54, 20, bold, C.white);
  if (doc.subtitle) text(fit(doc.subtitle, font, 10, contentW), MARGIN, H - 74, 10, font, C.white, 0.9);
  y = H - bandH - 18;

  // ── Key figures ─────────────────────────────────────────────────────
  if (doc.facts.length) {
    const perRow = Math.min(doc.facts.length, doc.landscape ? 6 : 4);
    const gap = 8;
    const boxW = (contentW - gap * (perRow - 1)) / perRow;
    const boxH = 42;
    doc.facts.forEach((fact, i) => {
      const col = i % perRow;
      if (col === 0 && i > 0) y -= boxH + gap;
      const x = MARGIN + col * (boxW + gap);
      roundedRect(page, x, y, boxW, boxH, 8, C.factBg);
      text(fit(fact.label.toUpperCase(), bold, 6.5, boxW - 16), x + 8, y - 14, 6.5, bold, C.muted);
      const value = formatCell(fact.value, fact.kind) || "—";
      text(fit(value, bold, 12, boxW - 16), x + 8, y - 32, 12, bold, fact.tone ? TONE[fact.tone]! : C.ink);
    });
    y -= boxH + 22;
  }

  // ── Tables ──────────────────────────────────────────────────────────
  const drawHeader = (cols: ReportColumn[], widths: number[]) => {
    page.drawRectangle({ x: MARGIN, y: y - HEAD_H, width: contentW, height: HEAD_H, color: C.head });
    let x = MARGIN;
    cols.forEach((c, i) => {
      const w = widths[i]!;
      const label = fit(c.label, bold, HEAD_SIZE, w - CELL_PAD * 2);
      const tx = isNumeric(c.kind) ? x + w - CELL_PAD - bold.widthOfTextAtSize(label, HEAD_SIZE) : x + CELL_PAD;
      text(label, tx, y - HEAD_H / 2 - HEAD_SIZE * 0.35, HEAD_SIZE, bold);
      x += w;
    });
    y -= HEAD_H;
  };

  const drawRow = (cols: ReportColumn[], widths: number[], row: Record<string, CellValue>, opts: { zebra?: boolean; total?: boolean }) => {
    if (opts.zebra) page.drawRectangle({ x: MARGIN, y: y - ROW_H, width: contentW, height: ROW_H, color: C.zebra });
    if (opts.total) page.drawLine({ start: { x: MARGIN, y }, end: { x: MARGIN + contentW, y }, thickness: 1, color: C.brand });
    let x = MARGIN;
    cols.forEach((c, i) => {
      const w = widths[i]!;
      const raw = clean(formatCell(row[c.key], c.kind));
      if (raw) {
        const tone = c.kind === "status" ? TONE[STATUS_TONE[raw] ?? ""] : undefined;
        const f = opts.total || tone ? bold : font;
        const value = fit(raw, f, BODY_SIZE, w - CELL_PAD * 2);
        const tx = isNumeric(c.kind) ? x + w - CELL_PAD - f.widthOfTextAtSize(value, BODY_SIZE) : x + CELL_PAD;
        text(value, tx, y - ROW_H / 2 - BODY_SIZE * 0.35, BODY_SIZE, f, tone ?? C.ink);
      }
      x += w;
    });
    y -= ROW_H;
  };

  for (const table of doc.tables) {
    const cols = table.columns;
    const widths = columnWidths(table, contentW, font, bold);
    // Keep the title with its header and first rows.
    if (y - (24 + HEAD_H + ROW_H * 2) < bottom) newPage();
    text(table.title, MARGIN, y - 12, 11.5, bold);
    const count = `${table.rows.length} ${table.rows.length === 1 ? "row" : "rows"}`;
    text(count, MARGIN + bold.widthOfTextAtSize(table.title, 11.5) + 8, y - 12, 8, font, C.muted);
    y -= 22;
    drawHeader(cols, widths);

    if (table.rows.length === 0) {
      text(table.emptyText ?? "Nothing to show", MARGIN + CELL_PAD, y - 14, BODY_SIZE, font, C.muted);
      y -= ROW_H + 4;
    }
    table.rows.forEach((row, i) => {
      if (y - ROW_H < bottom) {
        newPage();
        text(`${table.title} (continued)`, MARGIN, y - 10, 9, bold, C.muted);
        y -= 18;
        drawHeader(cols, widths);
      }
      drawRow(cols, widths, row, { zebra: i % 2 === 1 });
    });
    if (table.totals) {
      if (y - ROW_H < bottom) {
        newPage();
        drawHeader(cols, widths);
      }
      drawRow(cols, widths, table.totals, { total: true });
    }
    page.drawLine({ start: { x: MARGIN, y }, end: { x: MARGIN + contentW, y }, thickness: 0.6, color: C.line });
    y -= 22;
  }

  // ── Footer on every page ────────────────────────────────────────────
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    const left = fit(`${BUSINESS_NAME} · ${doc.title}`, font, 7.5, contentW - 80);
    const right = `Page ${i + 1} of ${pages.length}`;
    p.drawLine({ start: { x: MARGIN, y: MARGIN + 12 }, end: { x: W - MARGIN, y: MARGIN + 12 }, thickness: 0.6, color: C.line });
    p.drawText(left, { x: MARGIN, y: MARGIN, size: 7.5, font, color: C.muted });
    p.drawText(right, { x: W - MARGIN - font.widthOfTextAtSize(right, 7.5), y: MARGIN, size: 7.5, font, color: C.muted });
  });

  return pdf.save();
}
