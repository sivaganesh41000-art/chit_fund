import { z } from "zod";
import { DEFAULT_COMMISSION_PERCENT, INSTALLMENT_TOLERANCE_PERCENT, MAX_CHIT_VALUE, MAX_COMMISSION_PERCENT, MAX_MEMBERS, MIN_MEMBERS, PAYMENT_MODES, ROLES } from "./rules";

/**
 * Zod schemas shared by forms (client) and the data layer (server),
 * so both sides enforce exactly the same rules.
 */

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date")
  // Round-trip so impossible days like 2026-02-31 (which Date.parse quietly accepts) fail.
  .refine((s) => {
    const ms = Date.parse(`${s}T00:00:00Z`);
    return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === s;
  }, "Enter a valid date");

const rupees = (label: string) =>
  z.coerce.number({ invalid_type_error: `${label} must be a number` }).int(`${label} must be a whole number of rupees`);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

/** Keep only digits and drop an Indian country code: "+91 98765-43210" -> "9876543210" */
export function normalizePhone(raw: string) {
  const digits = raw.replace(/\D/g, "");
  return digits.length > 10 && digits.startsWith("91") ? digits.slice(-10) : digits.replace(/^0/, "");
}

export const phoneSchema = z
  .string()
  .transform(normalizePhone)
  .refine((p) => /^[6-9]\d{9}$/.test(p), "Enter a valid 10-digit mobile number");

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/**
 * Why a group's money terms don't add up, or null when they do. Shared by the create
 * form, createGroup and updateGroup (which checks the merged, saved-plus-changed terms).
 */
export function installmentProblem(g: { chitValue: number; memberLimit: number; monthlyInstallment: number }): string | null {
  if (!(g.chitValue > 0 && g.memberLimit > 0 && g.monthlyInstallment > 0)) return null;
  if (g.monthlyInstallment > g.chitValue) return "Monthly installment can't be more than the chit value";
  const collected = g.monthlyInstallment * g.memberLimit;
  const off = (Math.abs(collected - g.chitValue) / g.chitValue) * 100;
  if (off <= INSTALLMENT_TOLERANCE_PERCENT) return null;
  return `${g.memberLimit} members × ${inr(g.monthlyInstallment)} collects ${inr(collected)} a month, but the chit value is ${inr(g.chitValue)}. Did you mean ${inr(g.chitValue / g.memberLimit)}?`;
}

/** The group fields without the cross-field check, so updates can use `.partial()`. */
export const groupFieldsSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a group name").min(2, "Group name is too short").max(60, "Group name is too long"),
    chitValue: rupees("Chit value").positive("Chit value must be more than 0").max(MAX_CHIT_VALUE, "Chit value can be at most ₹1 crore"),
    memberLimit: z.coerce
      .number()
      .int()
      .min(MIN_MEMBERS, `A group needs at least ${MIN_MEMBERS} members`)
      .max(MAX_MEMBERS, `A group can have at most ${MAX_MEMBERS} members`),
    durationMonths: z.coerce.number().int().min(1, "Duration must be at least 1 month").max(120),
    monthlyInstallment: rupees("Monthly installment").positive("Monthly installment must be more than 0"),
    startDate: isoDate,
    dueDay: z.coerce.number().int().min(1).max(28, "Due day must be between 1 and 28"),
    graceDays: z.coerce.number().int().min(0).max(30),
    status: z.enum(["Active", "Completed"]).default("Active"),
    commissionPercent: z.coerce
      .number({ invalid_type_error: "Commission must be a number" })
      .min(0, "Commission can't be negative")
      .max(MAX_COMMISSION_PERCENT, `Commission can be at most ${MAX_COMMISSION_PERCENT}%`)
      .refine((n) => Number.isInteger(n * 100), "Use at most 2 decimal places")
      .default(DEFAULT_COMMISSION_PERCENT),
  })
  .strict();

export const groupInputSchema = groupFieldsSchema.superRefine((g, ctx) => {
  const problem = installmentProblem(g);
  if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["monthlyInstallment"], message: problem });
});
export type GroupInput = z.input<typeof groupInputSchema>;

export const customerInputSchema = z
  .object({
    name: z.string().trim().min(2, "Name is too short").max(80, "Name is too long"),
    phone: phoneSchema,
    email: z
      .union([z.literal(""), z.string().trim().toLowerCase().email("Enter a valid email")])
      .optional()
      .transform((v) => (v ? v : undefined)),
    area: optionalText(60),
    address: optionalText(300),
    nominee: optionalText(80),
  })
  .strict();
export type CustomerInput = z.input<typeof customerInputSchema>;

export const membershipInputSchema = z
  .object({
    customerId: z.string().min(1),
    groupId: z.string().min(1),
    ticketNo: z.coerce.number().int().min(1).max(MAX_MEMBERS).optional(),
    joinedOn: isoDate.optional(),
  })
  .strict();
export type MembershipInput = z.input<typeof membershipInputSchema>;

export const paymentInputSchema = z
  .object({
    membershipId: z.string().min(1),
    /** Ignored: the server works out the month(s) from what is still unpaid. Kept so old clients still validate. */
    monthNo: z.coerce.number().int().min(1).optional(),
    amount: rupees("Amount").positive("Amount must be more than 0"),
    paidOn: isoDate,
    mode: z.enum(PAYMENT_MODES),
    reference: optionalText(80),
    recordedById: z.string().optional(),
  })
  .strict();
export type PaymentInput = z.input<typeof paymentInputSchema>;

export const auctionInputSchema = z
  .object({
    groupId: z.string().min(1),
    monthNo: z.coerce.number().int().min(1),
    winnerMembershipId: z.string().min(1, "Choose the winner"),
    bidDiscount: rupees("Bid / discount").min(0, "Bid / discount cannot be negative"),
    prizeAmountPaid: rupees("Prize amount").positive("Prize amount must be more than 0"),
    auctionDate: isoDate,
    notes: optionalText(500),
    enteredById: z.string().optional(),
  })
  .strict();
export type AuctionInput = z.input<typeof auctionInputSchema>;

export const userNameSchema = z.string().trim().min(2, "Enter a name").max(60, "Name is too long (60 characters at most)");
export const userEmailSchema = z.string().trim().toLowerCase().max(254, "Email is too long").email("Enter a valid email address");

export const userInputSchema = z
  .object({
    name: userNameSchema,
    email: userEmailSchema,
    password: z.string().min(8, "Password must be at least 8 characters"),
    role: z.enum(ROLES),
    notifyByEmail: z.boolean().default(false),
  })
  .strict();
export type UserInput = z.input<typeof userInputSchema>;

/** Name and email changes to an existing user follow the same rules as a new one. */
export const userUpdateSchema = z.object({ name: userNameSchema.optional(), email: userEmailSchema.optional() });
