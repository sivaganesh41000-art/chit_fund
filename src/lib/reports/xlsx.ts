import { strToU8, zipSync } from "fflate";
import { formatDateTime } from "@/lib/format";
import type { CellValue, ColumnKind, ReportDoc, ReportTable } from "./doc";

/**
 * Writes a ReportDoc as an .xlsx workbook: a "Summary" sheet with the title and key
 * figures, then one sheet per table with a frozen, filterable header row. Amounts are
 * real numbers in Indian format (₹1,00,000) and dates are real dates (DD-MM-YYYY), so
 * the owner can sort, filter and add them up in Excel or Google Sheets.
 */

// Indian grouping in any Excel locale: ₹1,00,00,000 / ₹1,00,000 / ₹10,000.
const RUPEE_FORMAT = '[>=10000000]"₹"##\\,##\\,##\\,##0;[>=100000]"₹"##\\,##\\,##0;"₹"#,##0';

/** Indexes into cellXfs in styles.xml below. */
const S = { text: 0, header: 1, money: 2, date: 3, int: 4, title: 5, subtitle: 6, totalText: 7, totalMoney: 8, totalInt: 9, label: 10 } as const;

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="${escapeXml(RUPEE_FORMAT)}"/><numFmt numFmtId="165" formatCode="dd\\-mm\\-yyyy"/></numFmts>
<fonts count="4">
<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="16"/><color rgb="FF5B21B6"/><name val="Calibri"/><family val="2"/></font>
<font><i/><sz val="10"/><color rgb="FF6B7280"/><name val="Calibri"/><family val="2"/></font>
</fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEDE9FE"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF8B5CF6"/></bottom><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF8B5CF6"/></top><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="11">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1"/>
<xf numFmtId="164" fontId="1" fillId="0" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/>
<xf numFmtId="3" fontId="1" fillId="0" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function escapeXml(text: string) {
  return text
    // Characters XML 1.0 can't hold at all (stray control codes pasted into notes).
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** 0 → "A", 26 → "AA" */
export function columnLetter(index: number): string {
  let n = index + 1;
  let letters = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    letters = String.fromCharCode(65 + r) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/** "2026-10-29" → Excel's day number (days since 30-12-1899). */
export function excelDate(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return Math.round((Date.UTC(y!, m! - 1, d!) - Date.UTC(1899, 11, 30)) / 86_400_000);
}

function cell(ref: string, value: CellValue, kind: ColumnKind | undefined, total = false) {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "number" && Number.isFinite(value) && (kind === "money" || kind === "int")) {
    const style = kind === "money" ? (total ? S.totalMoney : S.money) : total ? S.totalInt : S.int;
    return `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
  }
  if (kind === "date" && typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return `<c r="${ref}" s="${S.date}"><v>${excelDate(value)}</v></c>`;
  }
  return text(ref, String(value), total ? S.totalText : S.text);
}

function text(ref: string, value: string, style: number) {
  return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function sheetXml(rows: string[], { widths, freezeHeader, filterRef }: { widths: number[]; freezeHeader?: boolean; filterRef?: string }) {
  const view = freezeHeader
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    : `<sheetViews><sheetView workbookViewId="0"/></sheetViews>`;
  const cols = widths.length
    ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${view}${cols}<sheetData>${rows.join("")}</sheetData>${filterRef ? `<autoFilter ref="${filterRef}"/>` : ""}</worksheet>`;
}

function summarySheet(doc: ReportDoc) {
  const rows: string[] = [];
  let r = 1;
  const push = (cells: string) => {
    rows.push(`<row r="${r}">${cells}</row>`);
    r++;
  };
  push(text(`A${r}`, doc.title, S.title));
  if (doc.subtitle) push(text(`A${r}`, doc.subtitle, S.subtitle));
  push(text(`A${r}`, `Generated ${formatDateTime(doc.generatedAt)}`, S.subtitle));
  r++;
  for (const fact of doc.facts) push(text(`A${r}`, fact.label, S.label) + cell(`B${r}`, fact.value, fact.kind));
  if (doc.tables.length > 0) {
    r++;
    push(text(`A${r}`, "Sheets in this file", S.subtitle));
    for (const t of doc.tables) push(text(`A${r}`, `${t.title} (${t.rows.length})`, S.text));
  }
  return sheetXml(rows, { widths: [28, 22] });
}

function tableSheet(table: ReportTable) {
  const cols = table.columns;
  const last = columnLetter(cols.length - 1);
  const rows: string[] = [`<row r="1">${cols.map((c, i) => text(`${columnLetter(i)}1`, c.label, S.header)).join("")}</row>`];
  table.rows.forEach((row, i) => {
    const r = i + 2;
    rows.push(`<row r="${r}">${cols.map((c, j) => cell(`${columnLetter(j)}${r}`, row[c.key], c.kind)).join("")}</row>`);
  });
  if (table.totals) {
    const r = table.rows.length + 2;
    rows.push(`<row r="${r}">${cols.map((c, j) => cell(`${columnLetter(j)}${r}`, table.totals![c.key], c.kind, true)).join("")}</row>`);
  }
  const widths = cols.map((c) => Math.max(c.width ?? 12, c.label.length + 3));
  return sheetXml(rows, {
    widths,
    freezeHeader: true,
    filterRef: table.rows.length ? `A1:${last}${table.rows.length + 1}` : undefined,
  });
}

/** Excel sheet names: ≤ 31 characters, none of []:*?/\, unique, not "History". */
export function sheetNames(titles: string[]) {
  const used = new Set<string>(["summary"]);
  return titles.map((title) => {
    const base = title.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Sheet";
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()) || name.toLowerCase() === "history"; n++) {
      name = `${base.slice(0, 31 - String(n).length - 1)} ${n}`;
    }
    used.add(name.toLowerCase());
    return name;
  });
}

export function buildXlsx(doc: ReportDoc): Uint8Array {
  const names = ["Summary", ...sheetNames(doc.tables.map((t) => t.sheet ?? t.title))];
  const sheets = [summarySheet(doc), ...doc.tables.map(tableSheet)];

  const definedNames = doc.tables
    .map((t, i) => (t.rows.length ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i + 1}" hidden="1">'${names[i + 1]!.replace(/'/g, "''")}'!$A$1:$${columnLetter(t.columns.length - 1)}$${t.rows.length + 1}</definedName>` : ""))
    .join("");

  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`),
    "docProps/core.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${escapeXml(doc.title)}</dc:title><dc:creator>ChitFund Pro</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${escapeXml(doc.generatedAt)}</dcterms:created></cp:coreProperties>`),
    "xl/workbook.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${names.map((n, i) => `<sheet name="${escapeXml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>${definedNames ? `<definedNames>${definedNames}</definedNames>` : ""}</workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    "xl/styles.xml": strToU8(STYLES),
  };
  sheets.forEach((xml, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(xml)));
  return zipSync(files, { level: 6 });
}

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
