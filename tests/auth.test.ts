import { afterEach, describe, expect, it, vi } from "vitest";
import { can } from "@/lib/auth/permissions";
import { passwordFingerprint } from "@/lib/auth/session";
import { LOCK_MS, LoginThrottle, MAX_FAILURES } from "@/lib/auth/throttle";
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

describe("LoginThrottle", () => {
  it(`locks an email for 15 minutes after ${MAX_FAILURES} wrong passwords`, () => {
    let now = 0;
    const throttle = new LoginThrottle(() => now);
    for (let i = 0; i < MAX_FAILURES - 1; i++) throttle.recordFailure("a@b.in");
    expect(throttle.retryAfter("a@b.in")).toBe(0);
    throttle.recordFailure("a@b.in");
    expect(throttle.retryAfter("a@b.in")).toBe(LOCK_MS);
    expect(throttle.retryAfter("other@b.in")).toBe(0);
    now += LOCK_MS;
    expect(throttle.retryAfter("a@b.in")).toBe(0);
  });

  it("forgets failures after a successful sign-in", () => {
    const throttle = new LoginThrottle(() => 0);
    for (let i = 0; i < MAX_FAILURES - 1; i++) throttle.recordFailure("a@b.in");
    throttle.recordSuccess("a@b.in");
    throttle.recordFailure("a@b.in");
    expect(throttle.retryAfter("a@b.in")).toBe(0);
  });
});
