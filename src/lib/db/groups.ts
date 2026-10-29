import { groupInputSchema, type GroupInput } from "@/lib/validation";
import { cached, invalidate, REFERENCE_TTL_MS } from "./cache";
import { getDriver } from "./connection";
import type { Fields, StoredRecord } from "./driver";
import { DomainError, parseInput } from "./errors";
import { bool, nowISO, num, str } from "./fields";
import { GroupF, MembershipF, T } from "./schema";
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
    customerReminders: bool(f[GroupF.customerReminders]),
    createdAt: str(f[GroupF.createdAt]),
  };
}

function toFields(data: Partial<Omit<Group, "id" | "createdAt">>): Fields {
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
    ...(data.customerReminders !== undefined && { [GroupF.customerReminders]: data.customerReminders }),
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
  const data = parseInput(groupInputSchema.partial(), patch);
  const db = await getDriver();
  if (!(await db.find(T.groups, id))) throw new DomainError("NOT_FOUND", "Group not found");
  if (data.name !== undefined) await assertUniqueName(data.name, id);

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

  const [updated] = await db.update(T.groups, [{ id, fields: toFields(data) }]);
  invalidate(TAG);
  return toGroup(updated!);
}
