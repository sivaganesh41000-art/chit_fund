import type { FieldValue } from "./driver";

/** Readers that turn raw Airtable cell values (often missing) into safe defaults. */

export function str(value: FieldValue): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

export function optStr(value: FieldValue): string | undefined {
  const s = str(value);
  return s === "" ? undefined : s;
}

export function num(value: FieldValue): number {
  return typeof value === "number" ? value : Number(value) || 0;
}

export function bool(value: FieldValue): boolean {
  return value === true;
}

/** Airtable checkbox/link writes: send `false`/`[]` explicitly so updates can clear them. */
export function linkTo(id: string | undefined): string[] {
  return id ? [id] : [];
}

export function nowISO() {
  return new Date().toISOString();
}
