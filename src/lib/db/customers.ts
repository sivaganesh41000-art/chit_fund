import { customerInputSchema, normalizePhone, type CustomerInput } from "@/lib/validation";
import { cached, invalidate, REFERENCE_TTL_MS } from "./cache";
import { getDriver } from "./connection";
import type { Fields, StoredRecord } from "./driver";
import { DomainError, parseInput } from "./errors";
import { nowISO, optStr, str } from "./fields";
import { CustomerF, MembershipF, PaymentF, T } from "./schema";
import type { Customer } from "./types";

const TAG = "customers";

function toCustomer({ id, fields: f }: StoredRecord): Customer {
  return {
    id,
    name: str(f[CustomerF.name]),
    phone: normalizePhone(str(f[CustomerF.phone])),
    email: optStr(f[CustomerF.email]),
    area: optStr(f[CustomerF.area]),
    address: optStr(f[CustomerF.address]),
    nominee: optStr(f[CustomerF.nominee]),
    createdAt: str(f[CustomerF.createdAt]),
  };
}

function toFields(data: Partial<Omit<Customer, "id" | "createdAt">>): Fields {
  const out: Fields = {};
  if (data.name !== undefined) out[CustomerF.name] = data.name;
  if (data.phone !== undefined) out[CustomerF.phone] = data.phone;
  // Optional text fields: `null` clears them in Airtable.
  for (const key of ["email", "area", "address", "nominee"] as const) {
    if (key in data) out[CustomerF[key]] = data[key] ?? null;
  }
  return out;
}

export function listCustomers(): Promise<Customer[]> {
  return cached("customers:all", [TAG], REFERENCE_TTL_MS, async () => {
    const db = await getDriver();
    const rows = await db.select(T.customers, {
      fields: Object.values(CustomerF),
      sort: [{ field: CustomerF.name }],
    });
    return rows.map(toCustomer);
  });
}

export async function getCustomer(id: string) {
  return (await listCustomers()).find((c) => c.id === id) ?? null;
}

/** Fresh (uncached) lookup, used to guard against duplicate phone numbers. */
export async function findCustomerByPhone(phone: string) {
  const db = await getDriver();
  const [row] = await db.select(T.customers, {
    filter: { field: CustomerF.phone, digitsEq: normalizePhone(phone) },
    fields: Object.values(CustomerF),
    maxRecords: 1,
  });
  return row ? toCustomer(row) : null;
}

async function assertPhoneFree(phone: string, exceptId?: string) {
  const existing = await findCustomerByPhone(phone);
  if (existing && existing.id !== exceptId) {
    throw new DomainError("DUPLICATE", `This phone number already belongs to ${existing.name}`, "phone");
  }
}

export async function createCustomer(input: CustomerInput): Promise<Customer> {
  const data = parseInput(customerInputSchema, input);
  await assertPhoneFree(data.phone);
  const db = await getDriver();
  const [created] = await db.create(T.customers, [{ ...toFields(data), [CustomerF.createdAt]: nowISO() }]);
  invalidate(TAG);
  return toCustomer(created!);
}

export async function updateCustomer(id: string, patch: Partial<CustomerInput>): Promise<Customer> {
  const data = parseInput(customerInputSchema.partial(), patch);
  const db = await getDriver();
  if (!(await db.find(T.customers, id))) throw new DomainError("NOT_FOUND", "Customer not found");
  if (data.phone !== undefined) await assertPhoneFree(data.phone, id);
  const [updated] = await db.update(T.customers, [{ id, fields: toFields(data) }]);
  invalidate(TAG);
  return toCustomer(updated!);
}

/**
 * Permanently delete a customer — only allowed for someone who was never in a group and
 * never paid (e.g. created by mistake), so no payment history can be lost.
 */
export async function deleteCustomer(id: string) {
  const db = await getDriver();
  const row = await db.find(T.customers, id);
  if (!row) throw new DomainError("NOT_FOUND", "Customer not found");
  const [memberships, payments] = await Promise.all([
    db.select(T.memberships, { filter: { field: MembershipF.customerId, eq: id }, fields: [MembershipF.customerId], maxRecords: 1 }),
    db.select(T.payments, { filter: { field: PaymentF.customerId, eq: id }, fields: [PaymentF.customerId], maxRecords: 1 }),
  ]);
  if (memberships.length || payments.length) {
    throw new DomainError("CONFLICT", `${str(row.fields[CustomerF.name])} is in a group or has payments, so they can't be deleted`);
  }
  await db.destroy(T.customers, [id]);
  invalidate(TAG);
}
