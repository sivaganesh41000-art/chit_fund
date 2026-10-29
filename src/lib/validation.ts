import { z } from "zod";
import { MAX_MEMBERS, MIN_MEMBERS, PAYMENT_MODES, ROLES } from "./rules";

/**
 * Zod schemas shared by forms (client) and the data layer (server),
 * so both sides enforce exactly the same rules.
 */

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date")
  .refine((s) => !Number.isNaN(Date.parse(s)), "Enter a valid date");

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

export const groupInputSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a group name").min(2, "Group name is too short").max(60, "Group name is too long"),
    chitValue: rupees("Chit value").positive("Chit value must be more than 0"),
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
    customerReminders: z.boolean().default(false),
  })
  .strict();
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
    monthNo: z.coerce.number().int().min(1, "Choose the month"),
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

export const userInputSchema = z
  .object({
    name: z.string().trim().min(2).max(60),
    email: z.string().trim().toLowerCase().email("Enter a valid email"),
    password: z.string().min(8, "Password must be at least 8 characters"),
    role: z.enum(ROLES),
    notifyByEmail: z.boolean().default(false),
  })
  .strict();
export type UserInput = z.input<typeof userInputSchema>;

export const notificationSettingsSchema = z
  .object({
    remindBeforeDays: z.coerce.number().int().min(0).max(10, "At most 10 days before"),
    remindOnDueDate: z.boolean(),
    overdueEveryDays: z.coerce.number().int().min(0).max(30, "At most every 30 days"),
  })
  .strict();
export type NotificationSettings = z.output<typeof notificationSettingsSchema>;
