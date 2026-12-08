import { describe, expect, it } from "vitest";
import {
  amountForMonth,
  amountThroughMonth,
  currentMonthCollectionPercent,
  currentMonthNo,
  dueDateForMonth,
  memberDues,
  monthsDue,
  monthCellStatus,
  monthsFullyPaid,
  monthsOverdue,
  splitDiscount,
  totalChitAmount,
  earliestPaymentDate,
  monthRangeLabel,
  monthsCoveredBy,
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

describe("dividends", () => {
  it("splits the discount into the foreman's commission and an equal dividend per member", () => {
    const base = { chitValue: 100_000, commissionPercent: 5, monthlyInstallment: 5000 };
    // ₹20,000 − ₹5,000 commission = ₹15,000 over 20 members.
    expect(splitDiscount({ ...base, bidDiscount: 20_000, memberCount: 20 })).toEqual({ commission: 5000, dividend: 750 });
    // Odd rupees stay with the foreman.
    expect(splitDiscount({ ...base, bidDiscount: 20_000, memberCount: 7 })).toEqual({ commission: 5000, dividend: 2142 });
    // A discount smaller than the commission all goes to the foreman.
    expect(splitDiscount({ ...base, bidDiscount: 3000, memberCount: 20 })).toEqual({ commission: 3000, dividend: 0 });
    // Never more than the installment itself.
    expect(splitDiscount({ ...base, bidDiscount: 50_000, memberCount: 3 })).toEqual({ commission: 5000, dividend: 5000 });
    expect(splitDiscount({ ...base, commissionPercent: 2.5, bidDiscount: 20_000, memberCount: 10 })).toEqual({ commission: 2500, dividend: 1750 });
  });

  // Month 2's auction gave each member ₹750 back, so month 2 costs ₹4,250.
  const withDividend = { ...group, dividends: { 2: 750 } };

  it("lowers that month's amount only", () => {
    expect(amountForMonth(withDividend, 1)).toBe(5000);
    expect(amountForMonth(withDividend, 2)).toBe(4250);
    expect(amountThroughMonth(withDividend, 3)).toBe(14_250);
    expect(totalChitAmount(withDividend)).toBe(99_250);
  });

  it("fills months oldest first using the reduced amounts", () => {
    expect(monthsFullyPaid(withDividend, 9250)).toBe(2);
    expect(monthsFullyPaid(withDividend, 9249)).toBe(1);
    expect(monthCellStatus(withDividend, 9250, 2, "2026-10-20")).toBe("paid");
    expect(monthCellStatus(withDividend, 9250, 3, "2026-10-20")).toBe("overdue");
    // 20 Oct: months 1–6 are due and overdue.
    expect(memberDues(withDividend, 25_000, "2026-10-20")).toMatchObject({ expected: 29_250, outstanding: 4250, status: "overdue", nextUnpaidMonth: 6 });
    expect(memberDues(withDividend, 29_250, "2026-10-20")).toMatchObject({ outstanding: 0, status: "paid" });
  });

  it("measures this month's collection against the reduced amount", () => {
    const sixth = { ...group, dividends: { 6: 1000 } };
    // Months 1–5 = ₹25,000; month 6 = ₹4,000. One member paid it, one paid half.
    expect(currentMonthCollectionPercent(sixth, [29_000, 27_000], "2026-10-20")).toBe(75);
  });
});

describe("monthsCoveredBy", () => {
  const g = { startDate: "2026-01-05", dueDay: 5, graceDays: 3, durationMonths: 10, monthlyInstallment: 5000 };
  it("starts at the oldest unpaid month, whatever month someone picked", () => {
    expect(monthsCoveredBy(g, 0, 5000)).toEqual({ from: 1, to: 1 });
    expect(monthsCoveredBy(g, 5000, 15_000)).toEqual({ from: 2, to: 4 });
  });
  it("handles part-payments inside one month", () => {
    expect(monthsCoveredBy(g, 2000, 1000)).toEqual({ from: 1, to: 1 });
    expect(monthsCoveredBy(g, 2000, 4000)).toEqual({ from: 1, to: 2 });
  });
  it("labels ranges", () => {
    expect(monthRangeLabel(3, 3)).toBe("Month 3");
    expect(monthRangeLabel(2, 4)).toBe("Months 2–4");
  });
  it("allows payments from 30 days before the start", () => {
    expect(earliestPaymentDate(g)).toBe("2025-12-06");
  });
});
