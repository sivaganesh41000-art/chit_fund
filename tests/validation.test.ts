import { describe, expect, it } from "vitest";
import { paymentInputSchema } from "@/lib/validation";

const payment = (paidOn: string) =>
  paymentInputSchema.safeParse({ membershipId: "m1", monthNo: 1, amount: 500, paidOn, mode: "Cash" });

describe("dates", () => {
  it("accepts real calendar days, including 29 Feb in a leap year", () => {
    for (const day of ["2026-01-31", "2026-02-28", "2028-02-29", "2026-12-31"]) expect(payment(day).success).toBe(true);
  });

  it("refuses days that don't exist instead of rolling them into the next month", () => {
    for (const day of ["2026-02-29", "2026-02-31", "2026-04-31", "2026-13-01", "2026-00-10", "2026-01-00"]) {
      expect(payment(day).success).toBe(false);
    }
  });
});
