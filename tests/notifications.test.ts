import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { NextRequest } = await import("next/server");
const { GET: cronGET } = await import("@/app/api/cron/overdue/route");
const { runOverdueCheckAction, saveNotificationSettingsAction, sendTestEmailAction } = await import("@/app/(app)/more/notifications/actions");
const { markAllReadAction } = await import("@/app/(app)/notifications/actions");
const { setDriver } = await import("@/lib/db/connection");
const { MemoryDriver } = await import("@/lib/db/memory-driver");
const { createCustomer } = await import("@/lib/db/customers");
const { createGroup, updateGroup } = await import("@/lib/db/groups");
const { addMember } = await import("@/lib/db/memberships");
const { countUnreadNotifications, listNotifications } = await import("@/lib/db/notifications");
const { recordPayment } = await import("@/lib/db/payments");
const { getNotificationSettings, saveNotificationSettings } = await import("@/lib/db/settings");
const { createUser, getUser } = await import("@/lib/db/users");
const { passwordFingerprint } = await import("@/lib/auth/session");
const { SESSION_COOKIE, signSessionToken } = await import("@/lib/auth/token");
const { DEFAULT_REMINDERS } = await import("@/lib/rules");
const { buildOverdueReport, digestRecipients, isDeliverable, reminderFor } = await import("@/lib/notify/overdue");
const { customerReminderEmail, escapeHtml, overdueReportEmail, overdueReportSubject } = await import("@/lib/notify/emails");
const { setMailer } = await import("@/lib/notify/mailer");
const { runOverdueCheck } = await import("@/lib/notify/run");

// Month N is due on the 5th; overdue from the 9th (3 grace days).
const schedule = { startDate: "2026-05-01", dueDay: 5, graceDays: 3, durationMonths: 20, monthlyInstallment: 5000 };
const TODAY = "2026-10-20"; // months 1–6 are past their grace period

function fakeMailer({ fail = false } = {}) {
  const sent: { to: string[]; subject: string; html: string }[] = [];
  return {
    sent,
    mailer: {
      from: "chitfund.sridhar@gmail.com",
      async send(to: string[], c: { subject: string; html: string }) {
        if (fail) throw Object.assign(new Error("Invalid login"), { code: "EAUTH" });
        sent.push({ to, subject: c.subject, html: c.html });
      },
    },
  };
}

let phoneSeq = 0;
/** Group A: Ravi paid up, Suresh 2 months behind, Kavitha (has an email) nothing paid. */
async function setupGroups({ reminders = false } = {}) {
  const group = await createGroup({ name: "Group A", chitValue: 100_000, memberLimit: 20, ...schedule, customerReminders: reminders });
  const people = [
    { name: "Ravi Kumar", paid: 30_000 },
    { name: "Suresh <Pandian>", paid: 20_000 },
    { name: "Kavitha Chandran", paid: 0, email: "kavitha@gmail.com" },
  ];
  for (const p of people) {
    const c = await createCustomer({ name: p.name, phone: `98765${String(++phoneSeq).padStart(5, "0")}`, email: p.email });
    const m = await addMember({ customerId: c.id, groupId: group.id });
    if (p.paid) await recordPayment({ membershipId: m.id, monthNo: 1, amount: p.paid, paidOn: "2026-10-01", mode: "Cash" });
  }
  // A completed group never appears, however much is unpaid.
  const done = await createGroup({ name: "Old Group", chitValue: 100_000, memberLimit: 20, ...schedule });
  const c = await createCustomer({ name: "Old Member", phone: `98765${String(++phoneSeq).padStart(5, "0")}` });
  await addMember({ customerId: c.id, groupId: done.id });
  await updateGroup(done.id, { status: "Completed" });
  return group;
}

async function signInAs(role: "Owner" | "Collector", name: string, notifyByEmail = false) {
  const user = await createUser({ name, email: `${name.toLowerCase()}@gmail.com`, password: "password-123", role, notifyByEmail });
  const fresh = (await getUser(user.id))!;
  jar.set(SESSION_COOKIE, await signSessionToken({ sub: fresh.id, fp: passwordFingerprint(fresh.passwordHash), rm: false }));
  return user;
}

const env = { ...process.env };
beforeEach(() => {
  jar.clear();
  setDriver(new MemoryDriver());
  setMailer(undefined);
  delete process.env.OWNER_NOTIFY_EMAIL;
  delete process.env.CRON_SECRET;
});
afterEach(() => {
  setMailer(undefined);
  process.env = { ...env };
});

describe("overdue report", () => {
  it("lists active groups' members past due day + grace days, biggest first", () => {
    const g = (id: string, status: "Active" | "Completed" = "Active") => ({
      id, name: id, chitValue: 100_000, memberLimit: 20, status, customerReminders: false, createdAt: "", ...schedule,
    });
    const m = (id: string, groupId: string, ticketNo: number, paidTotal: number) => ({
      id, customerId: `c-${id}`, groupId, ticketNo, joinedOn: "", hasWonAuction: false, paidTotal,
    });
    const report = buildOverdueReport(
      {
        groups: [g("A"), g("B"), g("C", "Completed")],
        memberships: [m("1", "A", 1, 30_000), m("2", "A", 2, 22_500), m("3", "B", 1, 0), m("4", "C", 1, 0)],
        customers: [{ id: "c-2", name: "Suresh", phone: "9876500002", createdAt: "" }],
      },
      TODAY,
    );
    expect(report.groups.map((x) => [x.groupName, x.total])).toEqual([["B", 30_000], ["A", 7_500]]);
    expect(report.groups[1]!.members[0]).toMatchObject({ name: "Suresh", monthsOverdue: 2, amount: 7_500, daysOverdue: 42 });
    expect(report).toMatchObject({ memberCount: 2, total: 37_500 });
    expect(buildOverdueReport({ groups: [g("A")], memberships: [m("1", "A", 1, 30_000)], customers: [] }, TODAY).groups).toEqual([]);
  });
});

describe("reminder schedule", () => {
  const paidFiveMonths = 25_000; // month 6 is due on 5 Oct
  const at = (today: string, s = DEFAULT_REMINDERS) => reminderFor(schedule, paidFiveMonths, today, s)?.kind ?? null;

  it("reminds 2 days before, on the due date, then every 3 days while overdue", () => {
    expect(at("2026-10-02")).toBeNull();
    expect(at("2026-10-03")).toBe("before");
    expect(at("2026-10-05")).toBe("due");
    expect(at("2026-10-08")).toBeNull(); // still in grace
    expect(at("2026-10-09")).toBe("overdue"); // first day overdue
    expect(at("2026-10-10")).toBeNull();
    expect(at("2026-10-12")).toBe("overdue");
    expect(reminderFor(schedule, paidFiveMonths, "2026-10-12", DEFAULT_REMINDERS)).toMatchObject({ monthNo: 6, amount: 5000, daysOverdue: 4 });
  });

  it("can switch each reminder off", () => {
    const off = { remindBeforeDays: 0, remindOnDueDate: false, overdueEveryDays: 0 };
    expect(["2026-10-03", "2026-10-05", "2026-10-09"].map((d) => at(d, off))).toEqual([null, null, null]);
    expect(reminderFor(schedule, 100_000, "2026-10-05", DEFAULT_REMINDERS)).toBeNull(); // fully paid
  });
});

describe("recipients", () => {
  const user = (email: string, role: "Owner" | "Collector", notifyByEmail = true, active = true) => ({
    id: email, name: email, email, passwordHash: "", role, active, notifyByEmail, createdAt: "",
  });

  it("uses OWNER_NOTIFY_EMAIL for the owner, adds opted-in users, skips test addresses", () => {
    const users = [user("owner@chitfund.test", "Owner"), user("ramesh@gmail.com", "Collector"), user("off@gmail.com", "Collector", false)];
    expect(digestRecipients(users)).toEqual(["ramesh@gmail.com"]);
    expect(digestRecipients(users, " Sridhar@Gmail.com ")).toEqual(["sridhar@gmail.com", "ramesh@gmail.com"]);
    expect(isDeliverable("a@example.com")).toBe(false);
    expect(isDeliverable("a@localhost")).toBe(false);
  });
});

describe("emails", () => {
  it("uses the agreed subject and escapes customer names", () => {
    const report = {
      date: "2026-10-29",
      memberCount: 14,
      total: 70_000,
      groups: [{ groupId: "g", groupName: "Group A", total: 70_000, members: [{ membershipId: "m", customerId: "c", name: "<b>Ravi</b>", phone: "9876543210", ticketNo: 12, monthsOverdue: 2, amount: 10_000, daysOverdue: 9 }] }],
    };
    expect(overdueReportSubject(report)).toBe("⚠️ Chit Fund Overdue Report — 29 Oct 2026 — 14 members, ₹70,000 pending");
    const email = overdueReportEmail(report, "https://chitfund.example.app");
    expect(email.html).toContain("&lt;b&gt;Ravi&lt;/b&gt;");
    expect(email.html).not.toContain("<b>Ravi</b>");
    expect(email.html).toContain("https://chitfund.example.app/groups/g");
    expect(email.text).toContain("#12 <b>Ravi</b> (98765 43210) — 2 months, ₹10,000");
    expect(escapeHtml(`"'&`)).toBe("&quot;&#39;&amp;");

    const reminder = customerReminderEmail({ kind: "overdue", monthNo: 5, dueDate: "2026-09-05", amount: 10_000, daysOverdue: 42, groupId: "g", groupName: "Group A", customerId: "c", name: "Kavitha Chandran", email: "k@gmail.com", ticketNo: 3 });
    expect(reminder.subject).toBe("Overdue: ₹10,000 pending — Group A");
    expect(reminder.text).toContain("Hi Kavitha,");
  });
});

describe("daily overdue check", () => {
  it("emails one report, logs each group once, and never sends it twice a day", async () => {
    process.env.OWNER_NOTIFY_EMAIL = "sridhar@gmail.com";
    const group = await setupGroups();
    await createUser({ name: "Ramesh", email: "ramesh@gmail.com", password: "password-123", role: "Collector", notifyByEmail: true });
    const { mailer, sent } = fakeMailer();
    setMailer(mailer);

    const first = await runOverdueCheck(TODAY);
    expect(first.digest).toMatchObject({ status: "sent", recipients: ["sridhar@gmail.com", "ramesh@gmail.com"], groups: 1, members: 2, total: 40_000 });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toBe("⚠️ Chit Fund Overdue Report — 20 Oct 2026 — 2 members, ₹40,000 pending");
    expect(sent[0]!.html).toContain("Suresh &lt;Pandian&gt;");

    const [entry] = await listNotifications();
    expect(entry).toMatchObject({ type: "OwnerDigest", groupId: group.id, status: "Sent", read: false, subject: "Group A: 2 members overdue · ₹40,000" });
    expect(entry!.detail).toContain("Emailed to sridhar@gmail.com, ramesh@gmail.com");

    const again = await runOverdueCheck(TODAY);
    expect(again.digest.status).toBe("already-sent");
    expect(sent).toHaveLength(1);
    expect(await listNotifications()).toHaveLength(1);
    // A new day is a new report.
    expect((await runOverdueCheck("2026-10-21")).digest.status).toBe("sent");
  });

  it("shows alerts in the app without Gmail, then emails them once Gmail is set up", async () => {
    process.env.OWNER_NOTIFY_EMAIL = "sridhar@gmail.com";
    await setupGroups();
    setMailer(null);
    expect((await runOverdueCheck(TODAY)).digest.status).toBe("not-configured");
    expect(await listNotifications()).toMatchObject([{ status: "Skipped" }]);
    expect(await countUnreadNotifications()).toBe(1);

    const failing = fakeMailer({ fail: true });
    setMailer(failing.mailer);
    const failed = await runOverdueCheck(TODAY);
    expect(failed.digest).toMatchObject({ status: "failed" });
    expect(failed.digest.error).toContain("App Password");

    const { mailer, sent } = fakeMailer();
    setMailer(mailer);
    expect((await runOverdueCheck(TODAY)).digest.status).toBe("sent");
    expect(sent).toHaveLength(1);
    // The same entry was updated each time, not duplicated.
    expect(await listNotifications()).toMatchObject([{ status: "Sent" }]);
  });

  it("emails due customers in groups with reminders on, once a day", async () => {
    await setupGroups({ reminders: true });
    const { mailer, sent } = fakeMailer();
    setMailer(mailer);
    // Daily overdue reminders, so the run date doesn't decide whether Kavitha gets one.
    await saveNotificationSettings({ remindBeforeDays: 2, remindOnDueDate: true, overdueEveryDays: 1 });
    expect(await getNotificationSettings()).toMatchObject({ overdueEveryDays: 1 });

    const result = await runOverdueCheck(TODAY);
    expect(result.reminders).toMatchObject({ due: 1, sent: 1, failed: 0 });
    expect(sent.map((s) => s.to)).toContainEqual(["kavitha@gmail.com"]);
    const reminder = (await listNotifications()).find((n) => n.type === "CustomerReminder")!;
    expect(reminder).toMatchObject({ status: "Sent", read: true, recipient: "kavitha@gmail.com" });

    expect((await runOverdueCheck(TODAY)).reminders).toMatchObject({ due: 1, sent: 0, alreadySent: 1 });
  });
});

describe("cron endpoint", () => {
  const call = (auth?: string) =>
    cronGET(new NextRequest("http://localhost/api/cron/overdue", { headers: auth ? { authorization: auth } : {} }));

  it("needs CRON_SECRET and the matching bearer token", async () => {
    expect((await call()).status).toBe(503);
    process.env.CRON_SECRET = "s3cret-value";
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
    setMailer(null);
    const ok = await call("Bearer s3cret-value");
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ digest: { status: "nothing-overdue" } });
  });
});

describe("notification actions", () => {
  it("only the owner can run the check, send a test or change the schedule; anyone can clear the bell", async () => {
    await setupGroups();
    setMailer(null);
    await signInAs("Collector", "Ramesh");
    const denied = { ok: false, error: "You don't have permission to do that" };
    expect(await runOverdueCheckAction()).toEqual(denied);
    expect(await sendTestEmailAction()).toEqual(denied);
    expect(await saveNotificationSettingsAction(DEFAULT_REMINDERS)).toEqual(denied);

    await signInAs("Owner", "Sridhar", true);
    expect(await runOverdueCheckAction()).toMatchObject({ ok: true, result: { digest: { status: "not-configured" } } });
    expect(await sendTestEmailAction()).toMatchObject({ ok: false, error: expect.stringContaining("Gmail isn't set up") });
    expect(await saveNotificationSettingsAction({ ...DEFAULT_REMINDERS, overdueEveryDays: 31 })).toMatchObject({ ok: false, field: "overdueEveryDays" });

    const { mailer, sent } = fakeMailer();
    setMailer(mailer);
    expect(await sendTestEmailAction()).toEqual({ ok: true, message: "Test email sent to sridhar@gmail.com" });
    expect(sent[0]!.subject).toContain("test email");

    await signInAs("Collector", "Ravi");
    expect(await countUnreadNotifications()).toBeGreaterThan(0);
    expect(await markAllReadAction()).toMatchObject({ ok: true });
    expect(await countUnreadNotifications()).toBe(0);
  });
});
