import { DEFAULT_COMMISSION_PERCENT } from "@/lib/rules";
import { groupFieldsSchema, groupInputSchema, installmentProblem, type GroupInput } from "@/lib/validation";
import { cached, invalidate, REFERENCE_TTL_MS } from "./cache";
import { getDriver } from "./connection";
import type { Fields, StoredRecord } from "./driver";
import { DomainError, parseInput } from "./errors";
import { nowISO, num, str } from "./fields";
import { AuctionF, GroupF, MembershipF, NotificationF, PaymentF, T } from "./schema";
import type { Group, GroupStatus } from "./types";

const TAG = "groups";

/** Changing these after money has come in would silently rewrite everyone's dues. */
export const FINANCIAL_TERMS = ["chitValue", "monthlyInstallment", "durationMonths", "startDate"] as const;

function toGroup({ id, fields: f }: StoredRecord): Group {
  return {
    id,
    name: str(f[GroupF.name]),
    chitValue: num(f[GroupF.chitValue]),
    memberLimit: num(f[GroupF.memberLimit]),
    durationMonths: num(f[GroupF.durationMonths]),
    monthlyInstallment: num(f[GroupF.monthlyInstallment]),
    startDate: str(f[GroupF.startDate]),
    dueDay: num(f[GroupF.dueDay]) || 1,
    graceDays: num(f[GroupF.graceDays]),
    status: (str(f[GroupF.status]) || "Active") as GroupStatus,
    createdAt: str(f[GroupF.createdAt]),
    // Missing (groups made before commissions existed) means the default; 0 is a real 0%.
    commissionPercent: f[GroupF.commissionPercent] == null ? DEFAULT_COMMISSION_PERCENT : num(f[GroupF.commissionPercent]),
    dividends: parseDividends(f[GroupF.dividends]),
  };
}

function parseDividends(value: unknown): Record<number, number> {
  if (typeof value !== "string" || !value) return {};
  try {
    const out: Record<number, number> = {};
    for (const [month, amount] of Object.entries(JSON.parse(value) as Record<string, unknown>)) {
      if (Number(month) > 0 && typeof amount === "number" && amount > 0) out[Number(month)] = amount;
    }
    return out;
  } catch {
    return {};
  }
}

/** Store the dividends a group's auctions produced (called by the auctions repository). */
export async function writeGroupDividends(id: string, dividends: Record<number, number>) {
  const db = await getDriver();
  const json = Object.keys(dividends).length ? JSON.stringify(dividends) : null;
  await db.update(T.groups, [{ id, fields: { [GroupF.dividends]: json } }]);
  invalidate(TAG);
}

function toFields(data: Partial<Omit<Group, "id" | "createdAt" | "dividends">>): Fields {
  return {
    ...(data.name !== undefined && { [GroupF.name]: data.name }),
    ...(data.chitValue !== undefined && { [GroupF.chitValue]: data.chitValue }),
    ...(data.memberLimit !== undefined && { [GroupF.memberLimit]: data.memberLimit }),
    ...(data.durationMonths !== undefined && { [GroupF.durationMonths]: data.durationMonths }),
    ...(data.monthlyInstallment !== undefined && { [GroupF.monthlyInstallment]: data.monthlyInstallment }),
    ...(data.startDate !== undefined && { [GroupF.startDate]: data.startDate }),
    ...(data.dueDay !== undefined && { [GroupF.dueDay]: data.dueDay }),
    ...(data.graceDays !== undefined && { [GroupF.graceDays]: data.graceDays }),
    ...(data.status !== undefined && { [GroupF.status]: data.status }),
    ...(data.commissionPercent !== undefined && { [GroupF.commissionPercent]: data.commissionPercent }),
  };
}

async function fetchGroups() {
  const db = await getDriver();
  return (await db.select(T.groups, { fields: Object.values(GroupF), sort: [{ field: GroupF.name }] })).map(toGroup);
}

export function listGroups(): Promise<Group[]> {
  return cached("groups:all", [TAG], REFERENCE_TTL_MS, fetchGroups);
}

export async function getGroup(id: string) {
  return (await listGroups()).find((g) => g.id === id) ?? null;
}

async function assertUniqueName(name: string, exceptId?: string) {
  const wanted = name.trim().toLowerCase();
  const clash = (await fetchGroups()).find((g) => g.name.trim().toLowerCase() === wanted && g.id !== exceptId);
  if (clash) throw new DomainError("DUPLICATE", `A group named "${clash.name}" already exists`, "name");
}

export async function createGroup(input: GroupInput): Promise<Group> {
  const data = parseInput(groupInputSchema, input);
  await assertUniqueName(data.name);
  const db = await getDriver();
  const [created] = await db.create(T.groups, [{ ...toFields(data), [GroupF.createdAt]: nowISO() }]);
  invalidate(TAG);
  return toGroup(created!);
}

export async function updateGroup(id: string, patch: Partial<GroupInput>): Promise<Group> {
  const data = parseInput(groupFieldsSchema.partial(), patch);
  const db = await getDriver();
  const row = await db.find(T.groups, id);
  if (!row) throw new DomainError("NOT_FOUND", "Group not found");
  const touchesTerms = FINANCIAL_TERMS.some((key) => data[key] !== undefined);
  if (data.memberLimit !== undefined || touchesTerms) {
    const members = await db.select(T.memberships, {
      filter: { field: MembershipF.groupId, eq: id },
      fields: [MembershipF.groupId, MembershipF.paidTotal],
    });
    if (touchesTerms && members.some((m) => num(m.fields[MembershipF.paidTotal]) > 0)) {
      throw new DomainError(
        "CONFLICT",
        "Chit value, installment, duration and start date can't change after payments have been recorded",
      );
    }
    if (data.memberLimit !== undefined && members.length > data.memberLimit) {
      throw new DomainError(
        "CONFLICT",
        `This group already has ${members.length} members, so the limit cannot be ${data.memberLimit}`,
        "memberLimit",
      );
    }
  }

  // Check the terms as they will be after the change, not just the fields sent. A change
  // to the member limit alone is let through: once payments exist the money terms are
  // locked, and the owner would have no way to fix a mismatch.
  const saved = toGroup(row);
  const problem = installmentProblem({
    chitValue: data.chitValue ?? saved.chitValue,
    memberLimit: data.memberLimit ?? saved.memberLimit,
    monthlyInstallment: data.monthlyInstallment ?? saved.monthlyInstallment,
  });
  if (problem && (data.chitValue !== undefined || data.monthlyInstallment !== undefined)) {
    throw new DomainError("VALIDATION", problem, "monthlyInstallment");
  }
  if (data.name !== undefined) await assertUniqueName(data.name, id);

  const [updated] = await db.update(T.groups, [{ id, fields: toFields(data) }]);
  invalidate(TAG);
  return toGroup(updated!);
}

/**
 * PERMANENTLY delete a group and everything recorded under it: its payments, auctions,
 * notification entries and members (children first). Customers themselves stay. The owner
 * confirms by typing the group's name, so a stray tap can never wipe payment history.
 */
export async function deleteGroup(id: string, confirmName: string) {
  const db = await getDriver();
  const row = await db.find(T.groups, id);
  if (!row) throw new DomainError("NOT_FOUND", "Group not found");
  const name = str(row.fields[GroupF.name]);
  if (confirmName.trim().toLowerCase() !== name.trim().toLowerCase()) {
    throw new DomainError("VALIDATION", "Type the group's name exactly to confirm", "confirmName");
  }

  const children = [
    [T.payments, PaymentF.groupId],
    [T.auctions, AuctionF.groupId],
    [T.notifications, NotificationF.groupId],
    [T.memberships, MembershipF.groupId],
  ] as const;
  for (const [table, field] of children) {
    const rows = await db.select(table, { filter: { field, eq: id }, fields: [field] });
    if (rows.length) await db.destroy(table, rows.map((r) => r.id));
  }
  await db.destroy(T.groups, [id]);
  invalidate(TAG, "memberships", "payments", "auctions", "notifications");
  return { name };
}
