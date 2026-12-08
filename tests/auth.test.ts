import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { can } from "@/lib/auth/permissions";
import { passwordFingerprint } from "@/lib/auth/session";
import { afterFailure, loginChecks, recordFailure, recordSuccess, retryAfter, RULES, waitFor } from "@/lib/auth/throttle";
import { setDriver } from "@/lib/db/connection";
import { MemoryDriver } from "@/lib/db/memory-driver";
import { REMEMBER_SECONDS, safeNextPath, SHORT_SECONDS, signSessionToken, verifySessionToken } from "@/lib/auth/token";

afterEach(() => {
  vi.useRealTimers();
});

describe("session tokens", () => {
  it("round-trips the claims", async () => {
    const token = await signSessionToken({ sub: "rec1", fp: "abc", rm: true });
    expect(await verifySessionToken(token)).toEqual({ sub: "rec1", fp: "abc", rm: true });
  });

  it("rejects tampered or garbage tokens", async () => {
    const token = await signSessionToken({ sub: "rec1", fp: "abc", rm: false });
    const [header, payload, signature] = token.split(".");
    const forged = JSON.parse(Buffer.from(payload!, "base64url").toString());
    forged.sub = "recOWNER";
    const forgedToken = [header, Buffer.from(JSON.stringify(forged)).toString("base64url"), signature].join(".");
    expect(await verifySessionToken(forgedToken)).toBeNull();
    expect(await verifySessionToken("not-a-token")).toBeNull();
  });

  it("expires after 12 hours, or 30 days with remember me", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-29T10:00:00Z"));
    const short = await signSessionToken({ sub: "a", fp: "x", rm: false });
    const long = await signSessionToken({ sub: "a", fp: "x", rm: true });

    vi.setSystemTime(new Date(Date.parse("2026-10-29T10:00:00Z") + (SHORT_SECONDS + 60) * 1000));
    expect(await verifySessionToken(short)).toBeNull();
    expect(await verifySessionToken(long)).not.toBeNull();

    vi.setSystemTime(new Date(Date.parse("2026-10-29T10:00:00Z") + (REMEMBER_SECONDS + 60) * 1000));
    expect(await verifySessionToken(long)).toBeNull();
  });

  it("ties sessions to the current password", () => {
    expect(passwordFingerprint("$2a$10$hashA")).toBe(passwordFingerprint("$2a$10$hashA"));
    expect(passwordFingerprint("$2a$10$hashA")).not.toBe(passwordFingerprint("$2a$10$hashB"));
  });
});

describe("safeNextPath", () => {
  it("only allows same-site paths", () => {
    expect(safeNextPath("/groups?x=1")).toBe("/groups?x=1");
    expect(safeNextPath("//evil.com")).toBe("/");
    expect(safeNextPath("/\\evil.com")).toBe("/");
    expect(safeNextPath("https://evil.com")).toBe("/");
    expect(safeNextPath("/login")).toBe("/");
    expect(safeNextPath(null)).toBe("/");
  });
});

describe("permissions", () => {
  it("lets collectors record payments but nothing destructive", () => {
    expect(can("Collector", "payments.record")).toBe(true);
    for (const p of ["groups.manage", "customers.manage", "payments.delete", "auctions.manage", "users.manage", "reports.view"] as const) {
      expect(can("Collector", p)).toBe(false);
      expect(can("Owner", p)).toBe(true);
    }
  });
});

describe("login throttle rules", () => {
  const rule = RULES.pair;
  it(`locks after ${rule.max} failures and opens again when the lock ends`, () => {
    let entry;
    for (let i = 0; i < rule.max - 1; i++) entry = afterFailure(entry, rule, 0);
    expect(waitFor(entry, 0)).toBe(0);
    entry = afterFailure(entry, rule, 0);
    expect(waitFor(entry, 0)).toBe(rule.lockMs);
    expect(waitFor(entry, rule.lockMs)).toBe(0);
  });

  it("starts counting again once the window has passed", () => {
    let entry;
    for (let i = 0; i < rule.max - 1; i++) entry = afterFailure(entry, rule, 0);
    entry = afterFailure(entry, rule, rule.windowMs + 1);
    expect(entry.failures).toBe(1);
    expect(waitFor(entry, rule.windowMs + 1)).toBe(0);
  });
});

describe("login throttle (stored in the database)", () => {
  beforeEach(() => setDriver(new MemoryDriver()));

  it("locks the email+IP pair, but the same email from another IP still works", async () => {
    const attacker = loginChecks("owner@b.in", "9.9.9.9");
    for (let i = 0; i < RULES.pair.max; i++) await recordFailure(attacker, 1000);
    expect(await retryAfter(attacker, 1000)).toBe(RULES.pair.lockMs);
    expect(await retryAfter(loginChecks("owner@b.in", "1.2.3.4"), 1000)).toBe(0);
  });

  it("locks an IP that guesses many different emails", async () => {
    for (let i = 0; i < RULES.ip.max; i++) await recordFailure(loginChecks(`user${i}@b.in`, "9.9.9.9"), 1000);
    expect(await retryAfter(loginChecks("fresh@b.in", "9.9.9.9"), 1000)).toBe(RULES.ip.lockMs);
  });

  it("locks an email guessed from many IPs", async () => {
    for (let i = 0; i < RULES.email.max; i++) await recordFailure(loginChecks("owner@b.in", `10.0.0.${i}`), 1000);
    expect(await retryAfter(loginChecks("owner@b.in", "1.2.3.4"), 1000)).toBe(RULES.email.lockMs);
  });

  it("counts wrong passwords sent at the same moment", async () => {
    const checks = loginChecks("a@b.in", "1.1.1.1");
    await recordFailure(checks, 0);
    await Promise.all(Array.from({ length: RULES.pair.max - 1 }, () => recordFailure(checks, 0)));
    expect(await retryAfter(checks, 0)).toBe(RULES.pair.lockMs);
  });

  it("a correct password clears only that person's own counter", async () => {
    const checks = loginChecks("a@b.in", "1.1.1.1");
    for (let i = 0; i < RULES.pair.max - 1; i++) await recordFailure(checks, 0);
    await recordSuccess(checks);
    await recordFailure(checks, 0);
    expect(await retryAfter(checks, 0)).toBe(0);
  });
});
