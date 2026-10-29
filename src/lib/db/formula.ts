import type { Filter } from "./driver";

/** Escape a string for use inside a single-quoted Airtable formula literal. */
export function quote(value: string) {
  return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

function ref(field: string) {
  if (/[{}]/.test(field)) throw new Error(`Invalid field name: ${field}`);
  return `{${field}}`;
}

function literal(value: string | number) {
  return typeof value === "number" ? String(value) : quote(value);
}

/** Compile a portable Filter into an Airtable `filterByFormula` expression. */
export function toFormula(filter: Filter): string {
  if ("and" in filter) {
    if (filter.and.length === 0) return "TRUE()";
    return filter.and.length === 1 ? toFormula(filter.and[0]!) : `AND(${filter.and.map(toFormula).join(", ")})`;
  }
  if ("or" in filter) {
    if (filter.or.length === 0) return "FALSE()";
    return filter.or.length === 1 ? toFormula(filter.or[0]!) : `OR(${filter.or.map(toFormula).join(", ")})`;
  }
  if ("eq" in filter) {
    // Airtable leaves unchecked checkboxes empty, so booleans need special handling.
    if (typeof filter.eq === "boolean") return filter.eq ? ref(filter.field) : `NOT(${ref(filter.field)})`;
    return `${ref(filter.field)} = ${literal(filter.eq)}`;
  }
  if ("digitsEq" in filter) {
    return `REGEX_REPLACE(${ref(filter.field)}, '[^0-9]', '') = ${quote(filter.digitsEq.replace(/\D/g, ""))}`;
  }
  if ("in" in filter) {
    return toFormula({ or: filter.in.map((value) => ({ field: filter.field, eq: value })) });
  }
  const parts: string[] = [];
  if (filter.from) parts.push(`NOT(IS_BEFORE(${ref(filter.field)}, ${quote(filter.from)}))`);
  if (filter.to) parts.push(`NOT(IS_AFTER(${ref(filter.field)}, ${quote(filter.to)}))`);
  if (parts.length === 0) return "TRUE()";
  return parts.length === 1 ? parts[0]! : `AND(${parts.join(", ")})`;
}
