import { membershipInputSchema, type MembershipInput } from "@/lib/validation";
import { todayISO } from "@/lib/dates";
import { cached, invalidate, REFERENCE_TTL_MS } from "./cache";
import { getDriver } from "./connection";
import { listCustomers } from "./customers";
import type { StoredRecord } from "./driver";
import { DomainError, parseInput } from "./errors";
import { bool, linkTo, num, str } from "./fields";
import { CustomerF, GroupF, MembershipF, T } from "./schema";
import type { Membership } from "./types";

const TAG = "memberships";

export function membershipKey(customerId: string, groupId: string) {
  return `${customerId}:${groupId}`;
}

export function toMembership({ id, fields: f }: StoredRecord): Membership {
  return {
    id,
    customerId: str(f[MembershipF.customerId]),
    groupId: str(f[MembershipF.groupId]),
    ticketNo: num(f[MembershipF.ticketNo]),
    joinedOn: str(f[MembershipF.joinedOn]),
    hasWonAuction: bool(f[MembershipF.hasWonAuction]),
    paidTotal: num(f[MembershipF.paidTotal]),
  };
}

/** Plain columns only; the link columns exist for people browsing Airtable directly. */
const READ_FIELDS = [
  MembershipF.customerId,
  MembershipF.groupId,
  MembershipF.ticketNo,
  MembershipF.joinedOn,
  MembershipF.hasWonAuction,
  MembershipF.paidTotal,
];

export function listMemberships(): Promise<Membership[]> {
  return cached("memberships:all", [TAG], REFERENCE_TTL_MS, async () => {
    const db = await getDriver();
    return (await db.select(T.memberships, { fields: READ_FIELDS })).map(toMembership);
  });
}

export async function listGroupMembers(groupId: string) {
  return (await listMemberships()).filter((m) => m.groupId === groupId).sort((a, b) => a.ticketNo - b.ticketNo);
}

/** Every group a customer is in (used by the global search). */
export async function listCustomerMemberships(customerId: string) {
  return (await listMemberships()).filter((m) => m.customerId === customerId);
}

export async function getMembership(id: string) {
  return (await listMemberships()).find((m) => m.id === id) ?? null;
}

/** Fresh read of one group's members, used before any write that depends on them. */
async function fetchGroupMembers(groupId: string) {
  const db = await getDriver();
  const rows = await db.select(T.memberships, {
    filter: { field: MembershipF.groupId, eq: groupId },
    fields: READ_FIELDS,
  });
  return rows.map(toMembership);
}

/**
 * Add a customer to a group. Enforces: group exists and is active, the same customer
 * is never in the same group twice, the group is not full, and ticket numbers are unique.
 */
export async function addMember(input: MembershipInput): Promise<Membership> {
  const data = parseInput(membershipInputSchema, input);
  const db = await getDriver();
  const [group, customer, members] = await Promise.all([
    db.find(T.groups, data.groupId),
    db.find(T.customers, data.customerId),
    fetchGroupMembers(data.groupId),
  ]);
  if (!group) throw new DomainError("NOT_FOUND", "Group not found");
  if (!customer) throw new DomainError("NOT_FOUND", "Customer not found");

  const { name: groupName, memberLimit } = assertOpenGroup(group);
  const customerName = str(customer.fields[CustomerF.name]);

  const existing = members.find((m) => m.customerId === data.customerId);
  if (existing) {
    throw new DomainError(
      "DUPLICATE",
      `${customerName} is already in this group (Ticket #${existing.ticketNo})`,
      "customerId",
    );
  }
  if (members.length >= memberLimit) {
    throw new DomainError("GROUP_FULL", `${groupName} is full (${members.length}/${memberLimit} members)`);
  }

  const taken = new Set(members.map((m) => m.ticketNo));
  let ticketNo = data.ticketNo;
  if (ticketNo !== undefined) {
    if (ticketNo > memberLimit) {
      throw new DomainError("VALIDATION", `Ticket number must be between 1 and ${memberLimit}`, "ticketNo");
    }
    if (taken.has(ticketNo)) throw new DomainError("DUPLICATE", `Ticket #${ticketNo} is already taken`, "ticketNo");
  } else {
    ticketNo = 1;
    while (taken.has(ticketNo)) ticketNo++;
  }

  const [created] = await db.create(T.memberships, [
    newMembershipFields(data.customerId, data.groupId, ticketNo, data.joinedOn ?? todayISO()),
  ]);
  invalidate(TAG);
  return toMembership(created!);
}

/**
 * Add several customers to a group in one go (create-group wizard, "Add members" sheet).
 * Same rules as addMember, checked once for the whole batch: nothing is written unless
 * every customer can join. Tickets fill the lowest free numbers in the order given.
 */
export async function addMembers(groupId: string, customerIds: string[], joinedOn = todayISO()): Promise<Membership[]> {
  if (customerIds.length === 0) return [];
  if (new Set(customerIds).size !== customerIds.length) {
    throw new DomainError("VALIDATION", "The same customer was picked twice");
  }
  const db = await getDriver();
  const [group, members, customers] = await Promise.all([
    db.find(T.groups, groupId),
    fetchGroupMembers(groupId),
    // Cached is fine here: only used to confirm customers exist, and creating one clears the cache.
    listCustomers(),
  ]);
  if (!group) throw new DomainError("NOT_FOUND", "Group not found");
  const { name: groupName, memberLimit } = assertOpenGroup(group);

  const names = new Map(customers.map((c) => [c.id, c.name]));
  const unknown = customerIds.filter((id) => !names.has(id));
  if (unknown.length) throw new DomainError("NOT_FOUND", `${unknown.length} selected customer(s) no longer exist`);

  const already = members.filter((m) => customerIds.includes(m.customerId));
  if (already.length) {
    const list = already.map((m) => `${names.get(m.customerId)} (Ticket #${m.ticketNo})`).join(", ");
    throw new DomainError("DUPLICATE", `Already in this group: ${list}`, "customerId");
  }
  const free = memberLimit - members.length;
  if (customerIds.length > free) {
    throw new DomainError(
      "GROUP_FULL",
      free === 0
        ? `${groupName} is full (${members.length}/${memberLimit} members)`
        : `${groupName} has only ${free} place${free === 1 ? "" : "s"} left, but ${customerIds.length} were picked`,
    );
  }

  const taken = new Set(members.map((m) => m.ticketNo));
  let next = 1;
  const rows = customerIds.map((customerId) => {
    while (taken.has(next)) next++;
    taken.add(next);
    return newMembershipFields(customerId, groupId, next, joinedOn);
  });
  const created = await db.create(T.memberships, rows);
  invalidate(TAG);
  return created.map(toMembership);
}

function assertOpenGroup(group: StoredRecord) {
  const name = str(group.fields[GroupF.name]);
  if (str(group.fields[GroupF.status]) === "Completed") {
    throw new DomainError("GROUP_CLOSED", `${name} is completed; no new members can join`);
  }
  return { name, memberLimit: num(group.fields[GroupF.memberLimit]) };
}

function newMembershipFields(customerId: string, groupId: string, ticketNo: number, joinedOn: string) {
  return {
    [MembershipF.key]: membershipKey(customerId, groupId),
    [MembershipF.customer]: linkTo(customerId),
    [MembershipF.group]: linkTo(groupId),
    [MembershipF.customerId]: customerId,
    [MembershipF.groupId]: groupId,
    [MembershipF.ticketNo]: ticketNo,
    [MembershipF.joinedOn]: joinedOn,
    [MembershipF.hasWonAuction]: false,
    [MembershipF.paidTotal]: 0,
  };
}

/** Only members with no payments and no auction win can be removed (mistakes at sign-up). */
export async function removeMember(id: string) {
  const db = await getDriver();
  const row = await db.find(T.memberships, id);
  if (!row) throw new DomainError("NOT_FOUND", "Member not found");
  const member = toMembership(row);
  if (member.paidTotal > 0 || member.hasWonAuction) {
    throw new DomainError("CONFLICT", "This member has payments or an auction win and cannot be removed");
  }
  await db.destroy(T.memberships, [id]);
  invalidate(TAG);
}

/** Internal: called by the payments/auctions repositories. */
export async function writeMembership(id: string, fields: { paidTotal?: number; hasWonAuction?: boolean }) {
  const db = await getDriver();
  await db.update(T.memberships, [
    {
      id,
      fields: {
        ...(fields.paidTotal !== undefined && { [MembershipF.paidTotal]: fields.paidTotal }),
        ...(fields.hasWonAuction !== undefined && { [MembershipF.hasWonAuction]: fields.hasWonAuction }),
      },
    },
  ]);
  invalidate(TAG);
}
