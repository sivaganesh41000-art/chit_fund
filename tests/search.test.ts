import { beforeAll, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));

const { NextRequest } = await import("next/server");
const { GET } = await import("@/app/api/search/route");
const { setDriver } = await import("@/lib/db/connection");
const { MemoryDriver } = await import("@/lib/db/memory-driver");
const { listCustomers } = await import("@/lib/db/customers");
const { listMemberships } = await import("@/lib/db/memberships");
const { listUsers } = await import("@/lib/db/users");
const { seedDatabase } = await import("@/lib/db/seed");
const { passwordFingerprint } = await import("@/lib/auth/session");
const { SESSION_COOKIE, signSessionToken } = await import("@/lib/auth/token");
const { highlightParts, matchScore, queryDigits } = await import("@/lib/search");
const { searchCustomers } = await import("@/lib/services/search");

const TODAY = "2026-10-29";

describe("matchScore", () => {
  const ravi = { name: "Ravi Kumar", phone: "9876543210", area: "Tambaram" };

  it("matches partial, case-insensitive names", () => {
    expect(matchScore(ravi, "rav")).toBeGreaterThan(0);
    expect(matchScore(ravi, "RAVI KUMAR")).toBe(100);
    expect(matchScore(ravi, "kum")).toBeGreaterThan(0);
    expect(matchScore(ravi, "priya")).toBe(0);
  });

  it("needs every word to match the name or area", () => {
    expect(matchScore(ravi, "ravi tam")).toBeGreaterThan(0);
    expect(matchScore(ravi, "ravi adyar")).toBe(0);
  });

  it("ranks better matches higher", () => {
    expect(matchScore(ravi, "ravi kumar")).toBeGreaterThan(matchScore(ravi, "ravi"));
    expect(matchScore(ravi, "ravi")).toBeGreaterThan(matchScore(ravi, "avi"));
  });

  it("matches phone numbers however they are typed", () => {
    expect(matchScore(ravi, "98765")).toBe(90);
    expect(matchScore(ravi, "43210")).toBe(70);
    expect(matchScore(ravi, "98765 43210")).toBe(90);
    expect(matchScore(ravi, "+91 98765 43210")).toBe(90);
    expect(matchScore(ravi, "+91 98765")).toBe(90);
    expect(matchScore(ravi, "11111")).toBe(0);
  });

  it("normalises typed digits", () => {
    expect(queryDigits("+91 98765")).toBe("98765");
    expect(queryDigits("09876543210")).toBe("9876543210");
    expect(queryDigits("919876543210")).toBe("9876543210");
  });
});

describe("highlightParts", () => {
  it("marks the typed words inside the name", () => {
    expect(highlightParts("Ravi Kumar", "ravi ku")).toEqual([
      { text: "Ravi", match: true },
      { text: " ", match: false },
      { text: "Ku", match: true },
      { text: "mar", match: false },
    ]);
    expect(highlightParts("Ravi Kumar", "98765")).toEqual([{ text: "Ravi Kumar", match: false }]);
  });
});

describe("searchCustomers on seeded data", () => {
  beforeAll(async () => {
    const db = new MemoryDriver();
    setDriver(db);
    await seedDatabase(db, { today: TODAY });
  });

  it("lists every group a customer is in, with ticket, months and dues", async () => {
    const memberships = await listMemberships();
    const { results } = await searchCustomers({ q: "", limit: 500, today: TODAY });
    expect(results).toHaveLength(120);
    for (const r of results) {
      const mine = memberships.filter((m) => m.customerId === r.id);
      expect(r.groups.map((g) => g.ticketNo).sort()).toEqual(mine.map((m) => m.ticketNo).sort());
      expect(r.totalOutstanding).toBe(r.groups.reduce((s, g) => s + g.outstanding, 0));
    }
  });

  it("shows both people who share a name, flagged so phone and area stand out", async () => {
    const { results } = await searchCustomers({ q: "ravi kumar", today: TODAY });
    const exact = results.filter((r) => r.name === "Ravi Kumar");
    expect(exact).toHaveLength(2);
    expect(exact.every((r) => r.sameNameCount === 1)).toBe(true);
    expect(new Set(exact.map((r) => r.phone)).size).toBe(2);
    // The area tells them apart.
    const tambaram = await searchCustomers({ q: "ravi kumar tambaram", today: TODAY });
    expect(tambaram.results.map((r) => r.area)).toEqual(["Tambaram"]);
  });

  it("finds a customer from part of their phone number", async () => {
    const someone = (await listCustomers())[17]!;
    const { results } = await searchCustomers({ q: someone.phone.slice(-6), today: TODAY });
    expect(results.map((r) => r.id)).toContain(someone.id);
    const full = await searchCustomers({ q: `+91 ${someone.phone.slice(0, 5)} ${someone.phone.slice(5)}`, today: TODAY });
    expect(full.results[0]!.id).toBe(someone.id);
  });

  it("puts the most overdue first when nothing is typed, and filters", async () => {
    const { results } = await searchCustomers({ q: "", limit: 500, today: TODAY });
    const overdue = results.map((r) => r.totalOverdue);
    expect(overdue).toEqual([...overdue].sort((a, b) => b - a));

    const dues = await searchCustomers({ filter: "dues", limit: 500, today: TODAY });
    expect(dues.results.every((r) => r.totalOutstanding > 0)).toBe(true);
    const multi = await searchCustomers({ filter: "multi", limit: 500, today: TODAY });
    expect(multi.results.every((r) => r.groups.length >= 2)).toBe(true);
    expect(multi.total).toBeGreaterThan(20);
  });

  it("pages through results", async () => {
    const first = await searchCustomers({ limit: 25, today: TODAY });
    const second = await searchCustomers({ offset: 25, limit: 25, today: TODAY });
    expect(first).toMatchObject({ total: 120, hasMore: true });
    expect(first.results).toHaveLength(25);
    expect(new Set([...first.results, ...second.results].map((r) => r.id)).size).toBe(50);
    const last = await searchCustomers({ offset: 100, limit: 25, today: TODAY });
    expect(last).toMatchObject({ hasMore: false });
    expect(last.results).toHaveLength(20);
  });

  it("API refuses signed-out requests and answers signed-in ones", async () => {
    jar.clear();
    const signedOut = await GET(new NextRequest("http://localhost/api/search?q=ravi"));
    expect(signedOut.status).toBe(401);

    const owner = (await listUsers()).find((u) => u.role === "Owner")!;
    jar.set(SESSION_COOKIE, await signSessionToken({ sub: owner.id, fp: passwordFingerprint(owner.passwordHash), rm: false }));
    const res = await GET(new NextRequest("http://localhost/api/search?q=ravi%20kumar&filter=bogus"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.results.length).toBeGreaterThanOrEqual(2);
    expect(res.headers.get("cache-control")).toContain("no-store");
  });
});
