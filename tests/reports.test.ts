import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { strFromU8, unzipSync } = await import("fflate");
const { PDFDocument } = await import("pdf-lib");
const { updateProfileAction } = await import("@/app/(app)/more/actions");
const { reportsGate } = await import("@/app/(app)/reports/owner-only");
const { setDriver } = await import("@/lib/db/connection");
const { MemoryDriver } = await import("@/lib/db/memory-driver");
const { createCustomer } = await import("@/lib/db/customers");
const { createGroup } = await import("@/lib/db/groups");
const { addMember } = await import("@/lib/db/memberships");
const { recordPayment } = await import("@/lib/db/payments");
const { createAuction } = await import("@/lib/db/auctions");
const { createUser, findUserByEmail, getUser } = await import("@/lib/db/users");
const { passwordFingerprint } = await import("@/lib/auth/session");
const { SESSION_COOKIE, signSessionToken } = await import("@/lib/auth/token");
const { fileSlug, formatCell } = await import("@/lib/reports/doc");
const { buildXlsx, columnLetter, excelDate, sheetNames } = await import("@/lib/reports/xlsx");
const { buildPdf } = await import("@/lib/reports/pdf");
const { monthRange, shiftMonth } = await import("@/lib/reports/build");
const reports = await import("@/lib/services/reports");

type ReportDoc = import("@/lib/reports/doc").ReportDoc;
type User = Awaited<ReturnType<typeof createUser>>;

// Month N is due on the 5th, overdue from the 9th. On 20-10-2026 months 1–6 are overdue.
const schedule = { startDate: "2026-05-01", dueDay: 5, graceDays: 3, durationMonths: 20, monthlyInstallment: 5000 };
const TODAY = "2026-10-20";

let owner: User;
let collector: User;
let phoneSeq = 0;

async function signInAs(user: User) {
  const fresh = (await getUser(user.id))!;
  jar.set(SESSION_COOKIE, await signSessionToken({ sub: fresh.id, fp: passwordFingerprint(fresh.passwordHash), rm: true }));
}

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

/**
 * Group A: Ravi paid ₹30,000 (won month 5), Suresh ₹20,000, Kavitha nothing.
 * Month 5's auction: ₹20,000 discount − ₹5,000 commission (5%) = ₹15,000 shared by 3 members,
 * so each gets a ₹5,000 dividend and month 5 costs nothing. Months 1–6 then total ₹25,000.
 */
async function setup() {
  const group = await createGroup({ name: "Group A", chitValue: 100_000, memberLimit: 20, ...schedule });
  const people = [
    { name: "Ravi Kumar", paid: 30_000, mode: "Cash" as const, by: owner },
    { name: "Suresh & Sons", paid: 20_000, mode: "UPI" as const, by: collector },
    { name: "Kavitha Chandran", paid: 0, mode: "Cash" as const, by: owner },
  ];
  const members = [];
  for (const p of people) {
    const c = await createCustomer({ name: p.name, phone: `98765${String(++phoneSeq).padStart(5, "0")}`, area: "Anna Nagar" });
    const m = await addMember({ customerId: c.id, groupId: group.id });
    if (p.paid) await recordPayment({ membershipId: m.id, monthNo: 1, amount: p.paid, paidOn: "2026-10-03", mode: p.mode, recordedById: p.by.id });
    members.push({ customer: c, membership: m });
  }
  await createAuction({
    groupId: group.id,
    monthNo: 5,
    winnerMembershipId: members[0]!.membership.id,
    bidDiscount: 20_000,
    prizeAmountPaid: 80_000,
    auctionDate: "2026-09-10",
    enteredById: owner.id,
  });
  return { group, members };
}

beforeEach(async () => {
  jar.clear();
  setDriver(new MemoryDriver());
  owner = await createUser({ name: "Sridhar", email: "owner@test.in", password: "owner-pass-1", role: "Owner" });
  collector = await createUser({ name: "Ramesh", email: "collector@test.in", password: "collector-pass-1", role: "Collector" });
});

describe("reports", () => {
  it("group collection: month-wise and member-wise figures that add up", async () => {
    const { group } = await setup();
    const { groups, report } = await reports.getCollectionReport(group.id, TODAY);
    expect(groups.map((g) => g.name)).toEqual(["Group A"]);
    expect(report).not.toBeNull();
    const months = report!.months;
    expect(months).toHaveLength(20);
    // Month 4: Ravi and Suresh paid it, Kavitha didn't.
    expect(months[3]).toMatchObject({ monthNo: 4, expected: 15_000, collected: 10_000, pending: 5_000, percent: 67, isDue: true });
    // Month 6: only Ravi.
    expect(months[5]).toMatchObject({ collected: 5_000, pending: 10_000 });
    expect(months[6]).toMatchObject({ isDue: false, pending: 0 });

    const facts = Object.fromEntries(report!.doc.facts.map((f) => [f.label, f.value]));
    expect(facts["Received so far"]).toBe(50_000);
    expect(facts["Due so far"]).toBe(75_000); // (5 months × ₹5,000 + month 5 at ₹0) × 3 members
    expect(facts["Outstanding"]).toBe(30_000);
    expect(facts["Defaulters"]).toBe(2);

    const [monthTable, memberTable] = report!.doc.tables;
    expect(monthTable!.rows[4]).toMatchObject({ month: 5, winner: "#1 Ravi Kumar", discount: 20_000, prize: 80_000, enteredBy: "Sridhar" });
    expect(memberTable!.rows.map((r) => [r.name, r.status, r.won])).toEqual([
      ["Ravi Kumar", "Paid", "Month 5"],
      ["Suresh & Sons", "Overdue", ""],
      ["Kavitha Chandran", "Overdue", ""],
    ]);
    expect(memberTable!.totals).toMatchObject({ paid: 50_000, outstanding: 30_000, overdue: 30_000 });
    expect(report!.doc.fileName).toBe("Collection-Group-A-20-10-2026");
  });

  it("defaulters: everyone past due day + grace days, filterable by group", async () => {
    const { group } = await setup();
    const all = await reports.getDefaultersReport(undefined, TODAY);
    const rows = all.doc.tables[0]!.rows;
    expect(rows.map((r) => [r.name, r.months, r.amount, r.area])).toEqual([
      ["Kavitha Chandran", 6, 25_000, "Anna Nagar"],
      ["Suresh & Sons", 1, 5_000, "Anna Nagar"],
    ]);
    expect(all.doc.tables[0]!.totals).toMatchObject({ amount: 30_000 });
    expect(all.groups).toEqual([{ id: group.id, name: "Group A", status: "Active", count: 2 }]);
    // An unknown group id falls back to "all".
    expect((await reports.getDefaultersReport("nope", TODAY)).groupId).toBeUndefined();
  });

  it("customer statement: groups and every payment", async () => {
    const { members } = await setup();
    const s = await reports.getCustomerStatement(members[1]!.customer.id, TODAY);
    expect(s!.doc.title).toBe("Statement — Suresh & Sons");
    const [groupsTable, payments] = s!.doc.tables;
    expect(groupsTable!.rows[0]).toMatchObject({ group: "Group A", months: "5 of 20", paid: 20_000, overdue: 5_000, status: "Overdue" });
    expect(payments!.rows).toHaveLength(1);
    expect(payments!.rows[0]).toMatchObject({ date: "2026-10-03", amount: 20_000, mode: "UPI" });
    expect(await reports.getCustomerStatement("missing", TODAY)).toBeNull();
  });

  it("monthly summary: due, received, by mode and by collector", async () => {
    await setup();
    const { summary } = await reports.getMonthlySummary("2026-10", TODAY);
    const facts = Object.fromEntries(summary.doc.facts.map((f) => [f.label, f.value]));
    expect(facts["Received"]).toBe(50_000);
    expect(facts["Payments"]).toBe(2);
    expect(facts["Installments due"]).toBe(15_000); // month 6 is due on 5 Oct
    expect(facts["Of which paid"]).toBe("33%");
    const [groupsTable, modes, collectors, payments] = summary.doc.tables;
    expect(groupsTable!.rows[0]).toMatchObject({ group: "Group A", month: "6 of 20", due: 15_000, paid: 5_000, received: 50_000 });
    expect(modes!.rows).toEqual([
      { name: "Cash", count: 1, amount: 30_000 },
      { name: "UPI", count: 1, amount: 20_000 },
    ]);
    expect(collectors!.rows.map((r) => r.name)).toEqual(["Sridhar", "Ramesh"]);
    expect(payments!.rows).toHaveLength(2);

    // September: month 5's auction, no payments.
    const sep = (await reports.getMonthlySummary("2026-09", TODAY)).summary;
    expect(sep.doc.tables[0]!.rows[0]).toMatchObject({ month: "5 of 20", winner: "#1 Ravi Kumar", prize: 80_000, received: 0 });
    expect(monthRange("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });

  it("auction history: newest first with totals", async () => {
    await setup();
    const { doc, groups } = await reports.getAuctionHistory(undefined, TODAY);
    expect(groups[0]).toMatchObject({ name: "Group A", count: 1 });
    expect(doc.tables[0]!.rows[0]).toMatchObject({ month: "5 of 20", winner: "Ravi Kumar", discount: 20_000, prize: 80_000, by: "Sridhar" });
    expect(doc.facts.find((f) => f.label === "Average discount")!.value).toBe("20.0% of chit");
  });

  it("reports are owner-only", async () => {
    await signInAs(collector);
    expect(await reportsGate()).not.toBeNull();
    await signInAs(owner);
    expect(await reportsGate()).toBeNull();
  });
});

const sample: ReportDoc = {
  title: "Test <report> & more",
  subtitle: "₹5,00,000 chit",
  fileName: "Test",
  generatedAt: "2026-10-20T04:30:00.000Z",
  facts: [{ label: "Overdue", value: 1_25_000, kind: "money", tone: "overdue" }],
  tables: [
    {
      title: "Members",
      columns: [
        { key: "name", label: "Name" },
        { key: "date", label: "Paid on", kind: "date" },
        { key: "amount", label: "Amount", kind: "money" },
        { key: "status", label: "Status", kind: "status" },
      ],
      rows: Array.from({ length: 120 }, (_, i) => ({ name: i === 0 ? "A & B <Traders>" : `Customer ${i}`, date: "2026-10-05", amount: 5000 * i, status: "Paid", __href: "/x" })),
      totals: { name: "Total", amount: 999 },
    },
    { title: "Members", columns: [{ key: "a", label: "A" }], rows: [] },
  ],
};

describe("export files", () => {
  it("formats cells the Indian way", () => {
    expect(formatCell(125000, "money")).toBe("₹1,25,000");
    expect(formatCell("2026-10-05", "date")).toBe("05-10-2026");
    expect(formatCell(null, "money")).toBe("");
    expect(fileSlug("Collection", "Group A / Oct", "29-10-2026")).toBe("Collection-Group-A-Oct-29-10-2026");
  });

  it("writes a valid Excel workbook with real numbers and dates", () => {
    expect(columnLetter(0)).toBe("A");
    expect(columnLetter(27)).toBe("AB");
    expect(excelDate("2026-10-05")).toBe(46300);
    expect(sheetNames(["Members", "Members", "a/b:c", "History"])).toEqual(["Members", "Members 2", "a b c", "History 2"]);

    const files = unzipSync(buildXlsx(sample));
    expect(Object.keys(files)).toEqual(expect.arrayContaining(["[Content_Types].xml", "xl/workbook.xml", "xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet3.xml"]));
    const workbook = strFromU8(files["xl/workbook.xml"]!);
    expect(workbook).toContain('name="Summary"');
    expect(workbook).toContain('name="Members 2"');
    const summary = strFromU8(files["xl/worksheets/sheet1.xml"]!);
    expect(summary).toContain("Test &lt;report&gt; &amp; more");
    expect(summary).toContain("<v>125000</v>");
    const sheet = strFromU8(files["xl/worksheets/sheet2.xml"]!);
    expect(sheet).toContain("A &amp; B &lt;Traders&gt;");
    expect(sheet).toContain("<v>46300</v>"); // a real date
    expect(sheet).toContain('<pane ySplit="1"');
    expect(sheet).toContain('<autoFilter ref="A1:D121"/>');
    expect(sheet).not.toContain("__href");
    expect(strFromU8(files["xl/styles.xml"]!)).toContain("&quot;₹&quot;##\\,##\\,##0");
  });

  it("writes a multi-page PDF with the app font", async () => {
    const fonts = {
      regular: readFileSync("public/fonts/PlusJakartaSans_400Regular.ttf"),
      bold: readFileSync("public/fonts/PlusJakartaSans_700Bold.ttf"),
    };
    const bytes = await buildPdf(sample, fonts);
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThan(2);
    expect(pdf.getTitle()).toBe("Test <report> & more");
    const landscape = await PDFDocument.load(await buildPdf({ ...sample, landscape: true }, fonts));
    const { width, height } = landscape.getPage(0).getSize();
    expect(width).toBeGreaterThan(height);
  });
});

describe("profile", () => {
  it("renames you, and changing your sign-in email needs your password", async () => {
    await signInAs(collector);
    expect(await updateProfileAction(null, form({ name: "Ramesh K", email: "collector@test.in" }))).toMatchObject({ ok: true, message: "Profile saved" });
    expect((await getUser(collector.id))!.name).toBe("Ramesh K");

    expect(await updateProfileAction(null, form({ name: "Ramesh K", email: "ramesh@test.in" }))).toMatchObject({ ok: false, field: "password" });
    expect(await updateProfileAction(null, form({ name: "Ramesh K", email: "owner@test.in", password: "collector-pass-1" }))).toMatchObject({ ok: false, field: "email" });
    expect(await updateProfileAction(null, form({ name: "Ramesh K", email: "Ramesh@Test.in", password: "collector-pass-1" }))).toMatchObject({ ok: true });
    expect((await findUserByEmail("ramesh@test.in", { fresh: true }))?.id).toBe(collector.id);
  });
});
