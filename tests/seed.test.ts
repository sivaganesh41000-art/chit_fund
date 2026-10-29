import { describe, expect, it } from "vitest";
import { backupDatabase } from "@/lib/db/backup";
import { clearBusinessData, countBusinessData } from "@/lib/db/clear";
import { setDriver } from "@/lib/db/connection";
import { listCustomers } from "@/lib/db/customers";
import { listGroups } from "@/lib/db/groups";
import { listMemberships } from "@/lib/db/memberships";
import { MemoryDriver } from "@/lib/db/memory-driver";
import { SCHEMA } from "@/lib/db/schema";
import { buildSeedPlan, seedDatabase } from "@/lib/db/seed";
import { MAX_MEMBERS, MIN_MEMBERS } from "@/lib/rules";
import { getDashboard } from "@/lib/services/dashboard";
import { listUsers } from "@/lib/db/users";

const TODAY = "2026-10-29";

describe("seed plan", () => {
  const plan = buildSeedPlan(TODAY);

  it("respects the group-size and membership rules", () => {
    plan.groups.forEach((group, gi) => {
      const members = plan.members.filter((m) => m.group === gi);
      expect(group.memberLimit).toBeGreaterThanOrEqual(MIN_MEMBERS);
      expect(group.memberLimit).toBeLessThanOrEqual(MAX_MEMBERS);
      expect(members.length).toBeLessThanOrEqual(group.memberLimit);
      // Never the same customer twice in one group.
      expect(new Set(members.map((m) => m.customer)).size).toBe(members.length);
      expect(members.filter((m) => m.hasWon).length).toBe(plan.auctions.filter((a) => a.group === gi).length);
    });
  });

  it("has customers in several groups and a same-name pair", () => {
    const groupsPerCustomer = new Map<number, number>();
    for (const m of plan.members) groupsPerCustomer.set(m.customer, (groupsPerCustomer.get(m.customer) ?? 0) + 1);
    expect([...groupsPerCustomer.values()].filter((n) => n >= 2).length).toBeGreaterThan(20);
    expect(Math.max(...groupsPerCustomer.values())).toBeLessThanOrEqual(3);
    expect(plan.customers[0]!.name).toBe(plan.customers[1]!.name);
    expect(plan.customers[0]!.phone).not.toBe(plan.customers[1]!.phone);
  });

  it("fits in Airtable's free plan (1,000 records per base)", () => {
    const total =
      2 +
      plan.groups.length +
      plan.customers.length +
      plan.members.length +
      plan.payments.length +
      plan.auctions.length +
      plan.notifications.length;
    expect(total).toBeLessThan(1000);
  });

  it("is deterministic for a given day", () => {
    expect(buildSeedPlan(TODAY)).toEqual(plan);
  });
});

describe("dashboard on seeded data", () => {
  it("adds up consistently", async () => {
    const db = new MemoryDriver();
    setDriver(db);
    const counts = await seedDatabase(db, { today: TODAY });
    const dashboard = await getDashboard(TODAY);

    expect(dashboard.stats.activeGroups).toBe(5);
    expect(dashboard.stats.totalCustomers).toBe(counts.customers);
    expect((await listMemberships()).length).toBe(counts.memberships);
    expect((await listCustomers()).length).toBe(120);

    const overdue = dashboard.pending.filter((p) => p.status === "overdue");
    expect(dashboard.stats.defaulters).toBe(overdue.length);
    expect(dashboard.stats.defaulters).toBeGreaterThan(0);
    expect(dashboard.stats.monthCollected).toBeGreaterThan(0);
    expect(dashboard.stats.monthCollected).toBeLessThanOrEqual(dashboard.stats.monthExpected);
    // Pending list leads with the longest-overdue members.
    expect(dashboard.pending[0]!.status).toBe("overdue");
    for (const g of dashboard.groups) expect(g.collectionPercent).toBeGreaterThanOrEqual(0);
  });
});

describe("clearing demo data", () => {
  it("empties every table except Users", async () => {
    const db = new MemoryDriver();
    setDriver(db);
    await seedDatabase(db, { today: TODAY });
    const before = await countBusinessData(db);
    expect(before.Customers).toBe(120);
    expect(before.Users).toBeUndefined();

    const cleared = await clearBusinessData(db);
    expect(cleared).toEqual(before);
    expect(Object.values(await countBusinessData(db)).every((n) => n === 0)).toBe(true);
    expect(await listGroups()).toEqual([]);
    expect(await listCustomers()).toEqual([]);
    expect((await listUsers()).length).toBe(2);
  });
});

describe("backing up", () => {
  it("saves every record of every table with all its fields, without changing anything", async () => {
    const db = new MemoryDriver();
    setDriver(db);
    const counts = await seedDatabase(db, { today: TODAY });
    const before = await countBusinessData(db);

    const backup = await backupDatabase(db, new Date("2026-10-30T09:15:00Z"));
    expect(backup).toMatchObject({ app: "chitfund", version: 1, createdAt: "2026-10-30T09:15:00.000Z", missing: [] });
    expect(Object.keys(backup.tables).sort()).toEqual(SCHEMA.map((t) => t.name).sort());
    expect(backup.tables.Customers).toHaveLength(counts.customers);
    expect(backup.tables.Users).toHaveLength(2);
    // Whole records, not just ids: a phone number survives the round trip.
    expect(backup.tables.Customers![0]!.fields.Phone).toBeTruthy();
    expect(JSON.parse(JSON.stringify(backup))).toEqual(backup);

    expect(await countBusinessData(db)).toEqual(before);
  });
});
