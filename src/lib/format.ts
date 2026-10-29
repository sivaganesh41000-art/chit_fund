/** All dates in the app are shown in Indian Standard Time. */
export const TIME_ZONE = "Asia/Kolkata";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

const numberFormatter = new Intl.NumberFormat("en-IN");

/** 100000 -> "₹1,00,000" */
export function formatINR(amount: number) {
  return inrFormatter.format(amount);
}

/** 1500 -> "1,500" */
export function formatNumber(value: number) {
  return numberFormatter.format(value);
}

/** Compact rupees for tight spaces: 250000 -> "₹2.5L", 12000000 -> "₹1.2Cr" */
export function formatINRCompact(amount: number) {
  if (amount >= 1_00_00_000) return `₹${trim(amount / 1_00_00_000)}Cr`;
  if (amount >= 1_00_000) return `₹${trim(amount / 1_00_000)}L`;
  if (amount >= 1_000) return `₹${trim(amount / 1_000)}K`;
  return formatINR(amount);
}

function trim(value: number) {
  return value.toFixed(1).replace(/\.0$/, "");
}

function istParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    weekday: "long",
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return {
    day: get("day"),
    month: get("month"),
    year: get("year"),
    weekday: get("weekday"),
    hour: Number(get("hour")),
  };
}

/** "9876543210" -> "98765 43210" */
export function formatPhone(phone: string) {
  return /^\d{10}$/.test(phone) ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone;
}

/** "2026-10-01" -> "Oct 2026" */
export function formatMonthYear(input: Date | string) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: TIME_ZONE, month: "short", year: "numeric" }).format(new Date(input));
}

/** 5 -> "5th", 22 -> "22nd" */
export function ordinal(n: number) {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${suffix}`;
}

/** -> "29-10-2026" */
export function formatDate(input: Date | string) {
  const { day, month, year } = istParts(new Date(input));
  return `${day}-${month}-${year}`;
}

const timeFormatter = new Intl.DateTimeFormat("en-IN", { timeZone: TIME_ZONE, hour: "numeric", minute: "2-digit" });

/** -> "29-10-2026, 9:05 am" */
export function formatDateTime(input: Date | string) {
  return `${formatDate(input)}, ${timeFormatter.format(new Date(input))}`;
}

/** -> "Thursday, 29-10-2026" */
export function formatLongDate(input: Date | string) {
  const { weekday } = istParts(new Date(input));
  return `${weekday}, ${formatDate(input)}`;
}

/** Greeting based on the current hour in IST. */
export function greeting(now = new Date()) {
  const { hour } = istParts(now);
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}
