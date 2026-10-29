import { describe, expect, it } from "vitest";
import {
  currentMonthCollectionPercent,
  currentMonthNo,
  dueDateForMonth,
  memberDues,
  monthsDue,
  monthsOverdue,
} from "@/lib/dues";

// Started 1 May 2026, ₹5,000 due on the 5th, 3 grace days, 20 months.
const group = { startDate: "2026-05-01", dueDay: 5, graceDays: 3, durationMonths: 20, monthlyInstallment: 5000 };

describe("schedule", () => {
  it("puts month N on the due day of the Nth calendar month", () => {
    expect(dueDateForMonth(group, 1)).toBe("2026-05-05");
    expect(dueDateForMonth(group, 6)).toBe("2026-10-05");
    expect(dueDateForMonth(group, 9)).toBe("2027-01-05");
  });

  it("never makes month 1 due before the group starts", () => {
    const late = { ...group, startDate: "2026-05-20" };
    expect(dueDateForMonth(late, 1)).toBe("2026-05-20");
    expect(dueDateForMonth(late, 2)).toBe("2026-06-05");
  });

  it("counts due and overdue months around the grace period", () => {
    expect(monthsDue(group, "2026-10-04")).toBe(5);
    expect(monthsDue(group, "2026-10-05")).toBe(6);
    expect(monthsOverdue(group, "2026-10-08")).toBe(5); // last grace day
    expect(monthsOverdue(group, "2026-10-09")).toBe(6);
    expect(monthsDue(group, "2026-04-30")).toBe(0);
    expect(monthsDue(group, "2030-01-01")).toBe(20); // capped at duration
  });

  it("reports the calendar chit month, clamped to the group's life", () => {
    expect(currentMonthNo(group, "2026-10-29")).toBe(6);
    expect(currentMonthNo(group, "2026-01-01")).toBe(1);
    expect(currentMonthNo(group, "2031-01-01")).toBe(20);
  });
});

describe("memberDues", () => {
  it("is paid when everything due is covered", () => {
    expect(memberDues(group, 30_000, "2026-10-29")).toMatchObject({ status: "paid", outstanding: 0, nextUnpaidMonth: 7 });
  });

  it("is due (not overdue) inside the grace period", () => {
    expect(memberDues(group, 25_000, "2026-10-07")).toMatchObject({ status: "due", outstanding: 5000, overdueAmount: 0 });
  });

  it("is partial when the latest month is part-paid inside grace", () => {
    expect(memberDues(group, 27_500, "2026-10-07")).toMatchObject({ status: "partial", outstanding: 2500 });
  });

  it("is overdue with days counted from the oldest unpaid month", () => {
    const dues = memberDues(group, 20_000, "2026-10-29");
    expect(dues).toMatchObject({ status: "overdue", outstanding: 10_000, overdueAmount: 10_000, nextUnpaidMonth: 5 });
    expect(dues.daysOverdue).toBe(51); // Sep 5 + 3 grace = Sep 8 → Oct 29
  });

  it("is upcoming before the first due date", () => {
    expect(memberDues(group, 0, "2026-05-02").status).toBe("upcoming");
  });
});

it("measures this month's collection across members", () => {
  expect(currentMonthCollectionPercent(group, [30_000, 27_500], "2026-10-29")).toBe(75);
  expect(currentMonthCollectionPercent(group, [], "2026-10-29")).toBe(0);
});
