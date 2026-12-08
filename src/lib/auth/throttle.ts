import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { deleteAttempts, findAttempts, updateAttempts, type AttemptEntry } from "@/lib/db/login-attempts";
import { secretKey } from "./token";

/**
 * Slows down password guessing. Counters live in the database, so they hold across
 * every Vercel server instance. Three counters are checked on each sign-in:
 *
 * - email + this IP: 5 wrong passwords in 15 min → that pair waits 15 min. Someone
 *   typing the owner's email on purpose locks out only themselves, not the owner.
 * - this IP:         20 wrong passwords in 15 min (any emails) → that IP waits 30 min.
 * - this email:      50 wrong passwords in an hour (from anywhere) → 30 min. Only a
 *   guessing attack spread over many IPs gets here.
 *
 * Emails and IPs are stored only as keyed hashes.
 */

export interface Rule {
  scope: string;
  max: number;
  windowMs: number;
  lockMs: number;
}

const MINUTE = 60_000;

export const RULES = {
  pair: { scope: "pair", max: 5, windowMs: 15 * MINUTE, lockMs: 15 * MINUTE },
  ip: { scope: "ip", max: 20, windowMs: 15 * MINUTE, lockMs: 30 * MINUTE },
  email: { scope: "email", max: 50, windowMs: 60 * MINUTE, lockMs: 30 * MINUTE },
  /** Wrong codes when changing a password (per user). */
  otp: { scope: "otp", max: 5, windowMs: 15 * MINUTE, lockMs: 15 * MINUTE },
} satisfies Record<string, Rule>;

/** The counter after one more failure (pure, so it is easy to test). */
export function afterFailure(entry: AttemptEntry | undefined, rule: Rule, now: number): AttemptEntry {
  const expired = !entry || now - entry.firstFailure > rule.windowMs;
  const next = expired ? { failures: 0, firstFailure: now, lockedUntil: 0 } : { ...entry };
  // A lock that is still running is never shortened by a new window starting.
  if (entry && entry.lockedUntil > now) next.lockedUntil = entry.lockedUntil;
  next.failures++;
  if (next.failures >= rule.max) next.lockedUntil = Math.max(next.lockedUntil, now + rule.lockMs);
  return next;
}

/** Milliseconds until this counter allows another try (0 = allowed). */
export function waitFor(entry: AttemptEntry | undefined, now: number) {
  return entry ? Math.max(0, entry.lockedUntil - now) : 0;
}

export interface Check {
  rule: Rule;
  /** Plain value, e.g. "a@b.in|1.2.3.4"; only its hash is stored. */
  value: string;
}

function keyOf({ rule, value }: Check) {
  return createHmac("sha256", secretKey()).update(`throttle:${rule.scope}:${value}`).digest("hex");
}

/** The visitor's IP as Vercel reports it (it sets these headers itself; clients can't fake them there). */
export async function clientIp() {
  const h = await headers();
  return h.get("x-real-ip")?.trim() || h.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

export function loginChecks(email: string, ip: string): Check[] {
  return [
    { rule: RULES.pair, value: `${email}|${ip}` },
    { rule: RULES.ip, value: ip },
    { rule: RULES.email, value: email },
  ];
}

/** Longest wait any of the counters asks for (0 = go ahead). */
export async function retryAfter(checks: Check[], now = Date.now()) {
  const found = await findAttempts(checks.map(keyOf));
  return Math.max(0, ...checks.map((c) => waitFor(found.get(keyOf(c)), now)));
}

export async function recordFailure(checks: Check[], now = Date.now()) {
  await updateAttempts(checks.map((c) => ({ key: keyOf(c), next: (current) => afterFailure(current, c.rule, now) })));
}

/**
 * After a correct password (or code): forget this person's own counter. The IP and
 * email-wide counters are left alone so a guesser can't reset them by signing in.
 */
export async function recordSuccess(checks: Check[]) {
  await deleteAttempts(checks.filter((c) => c.rule === RULES.pair || c.rule === RULES.otp).map(keyOf));
}

export function minutesText(ms: number) {
  const minutes = Math.ceil(ms / MINUTE);
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}
