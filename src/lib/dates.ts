import { TIME_ZONE } from "./format";

/**
 * Date-only helpers. Business dates are "YYYY-MM-DD" strings in IST; arithmetic is
 * done on UTC midnights so it never shifts across time zones or DST.
 */

export function todayISO(now = new Date()) {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function parseISODate(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return { year: y!, month: m!, day: d! };
}

function toUTC(iso: string) {
  const { year, month, day } = parseISODate(iso);
  return Date.UTC(year, month - 1, day);
}

function fromUTC(ms: number) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function makeISODate(year: number, month: number, day: number) {
  return fromUTC(Date.UTC(year, month - 1, day));
}

export function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDays(iso: string, days: number) {
  return fromUTC(toUTC(iso) + days * 86_400_000);
}

/** Shift by whole calendar months, returning { year, month } (month is 1-12). */
export function addMonths(year: number, month: number, delta: number) {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** Whole days from `a` to `b` (positive when b is later). */
export function daysBetween(a: string, b: string) {
  return Math.round((toUTC(b) - toUTC(a)) / 86_400_000);
}

export function startOfMonth(iso: string) {
  const { year, month } = parseISODate(iso);
  return makeISODate(year, month, 1);
}

export function endOfMonth(iso: string) {
  const { year, month } = parseISODate(iso);
  return makeISODate(year, month, daysInMonth(year, month));
}
