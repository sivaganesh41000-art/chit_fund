import { describe, expect, it } from "vitest";
import { toFormula } from "@/lib/db/formula";
import { MemoryDriver } from "@/lib/db/memory-driver";
import { RateLimiter, withRetry } from "@/lib/db/rate-limiter";

describe("toFormula", () => {
  it("compiles equality, booleans and lists", () => {
    expect(toFormula({ field: "GroupId", eq: "rec1" })).toBe("{GroupId} = 'rec1'");
    expect(toFormula({ field: "MonthNo", eq: 3 })).toBe("{MonthNo} = 3");
    expect(toFormula({ field: "Read", eq: false })).toBe("NOT({Read})");
    expect(toFormula({ field: "Active", eq: true })).toBe("{Active}");
    expect(toFormula({ field: "Id", in: ["a", "b"] })).toBe("OR({Id} = 'a', {Id} = 'b')");
    expect(toFormula({ field: "Id", in: [] })).toBe("FALSE()");
  });

  it("compares phone fields on digits only (Airtable formats them in formulas)", () => {
    expect(toFormula({ field: "Phone", digitsEq: "98400-12345" })).toBe(
      "REGEX_REPLACE({Phone}, '[^0-9]', '') = '9840012345'",
    );
  });

  it("compiles inclusive date ranges and nesting", () => {
    expect(toFormula({ and: [{ field: "GroupId", eq: "g" }, { field: "PaidOn", from: "2026-10-01", to: "2026-10-31" }] })).toBe(
      "AND({GroupId} = 'g', AND(NOT(IS_BEFORE({PaidOn}, '2026-10-01')), NOT(IS_AFTER({PaidOn}, '2026-10-31'))))",
    );
  });

  it("escapes quotes so user text cannot break the formula", () => {
    expect(toFormula({ field: "Name", eq: "O'Brien \\ x" })).toBe("{Name} = 'O\\'Brien \\\\ x'");
    expect(() => toFormula({ field: "Bad}Name", eq: "x" })).toThrow();
  });
});

describe("MemoryDriver", () => {
  it("filters, sorts and projects like Airtable", async () => {
    const db = new MemoryDriver();
    await db.create("P", [
      { G: "a", Amt: 5, Day: "2026-10-03", Read: false },
      { G: "b", Amt: 9, Day: "2026-09-30", Read: true },
      { G: "a", Amt: 1, Day: "2026-10-20" },
    ]);
    const rows = await db.select("P", {
      filter: { and: [{ field: "G", eq: "a" }, { field: "Day", from: "2026-10-01" }] },
      sort: [{ field: "Amt", direction: "desc" }],
      fields: ["Amt"],
    });
    expect(rows.map((r) => r.fields)).toEqual([{ Amt: 5 }, { Amt: 1 }]);
    // Unchecked checkboxes are "missing", exactly like Airtable.
    expect(await db.select("P", { filter: { field: "Read", eq: false } })).toHaveLength(2);

    await db.create("C", [{ Phone: "(984) 001-2345" }]);
    expect(await db.select("C", { filter: { field: "Phone", digitsEq: "9840012345" } })).toHaveLength(1);
  });
});

describe("RateLimiter", () => {
  it("never starts more than 5 requests in any 1-second window", async () => {
    let now = 0;
    const limiter = new RateLimiter(5, 1000, () => now, async (ms) => {
      now += ms;
    });
    const starts: number[] = [];
    await Promise.all(Array.from({ length: 12 }, () => limiter.acquire().then(() => starts.push(now))));
    for (const t of starts) expect(starts.filter((s) => s >= t && s < t + 1000).length).toBeLessThanOrEqual(5);
    expect(starts).toHaveLength(12);
  });
});

describe("withRetry", () => {
  const noSleep = async () => {};

  it("retries rate limits and server errors", async () => {
    let calls = 0;
    const result = await withRetry(
      async () => {
        calls++;
        if (calls === 1) throw Object.assign(new Error("rate"), { statusCode: 429 });
        if (calls === 2) throw Object.assign(new Error("boom"), { statusCode: 503 });
        return "ok";
      },
      { sleep: noSleep },
    );
    expect(result).toBe("ok");
    expect(calls).toBe(3);
  });

  it("does not retry client errors", async () => {
    let calls = 0;
    await expect(
      withRetry(
        async () => {
          calls++;
          throw Object.assign(new Error("bad field"), { statusCode: 422 });
        },
        { sleep: noSleep },
      ),
    ).rejects.toThrow("bad field");
    expect(calls).toBe(1);
  });
});
