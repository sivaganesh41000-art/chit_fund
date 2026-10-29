"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError, type ActionResult } from "@/lib/auth/actions-result";
import { requirePermission } from "@/lib/auth/session";
import { addMember, createCustomer, deleteCustomer, getMembership, removeMember, updateCustomer } from "@/lib/db";
import type { CustomerInput } from "@/lib/validation";

function formInput(formData: FormData): CustomerInput {
  const text = (key: string) => String(formData.get(key) ?? "");
  return {
    name: text("name"),
    phone: text("phone"),
    email: text("email"),
    area: text("area"),
    address: text("address"),
    nominee: text("nominee"),
  };
}

/** Full "New customer" form; on success opens their profile. */
export async function createCustomerAction(_previous: ActionResult, formData: FormData): Promise<ActionResult> {
  let id: string;
  try {
    await requirePermission("customers.manage");
    id = (await createCustomer(formInput(formData))).id;
  } catch (error) {
    return toActionError(error);
  }
  redirect(`/customers/${id}?new=1`);
}

export async function updateCustomerAction(customerId: string, _previous: ActionResult, formData: FormData): Promise<ActionResult> {
  try {
    await requirePermission("customers.manage");
    const c = await updateCustomer(customerId, formInput(formData));
    revalidatePath(`/customers/${customerId}`);
    return { ok: true, message: `${c.name} saved` };
  } catch (error) {
    return toActionError(error);
  }
}

export async function deleteCustomerAction(customerId: string): Promise<ActionResult> {
  try {
    await requirePermission("customers.manage");
    await deleteCustomer(customerId);
  } catch (error) {
    return toActionError(error);
  }
  redirect("/search?deleted=1");
}

/** "Add to a group" on the profile. The repository blocks joining the same group twice. */
export async function joinGroupAction(customerId: string, groupId: string): Promise<ActionResult> {
  try {
    await requirePermission("customers.manage");
    const m = await addMember({ customerId, groupId });
    revalidatePath(`/customers/${customerId}`);
    return { ok: true, message: `Added as Ticket #${m.ticketNo}` };
  } catch (error) {
    return toActionError(error);
  }
}

export async function removeMembershipAction(membershipId: string): Promise<ActionResult> {
  try {
    await requirePermission("customers.manage");
    const m = await getMembership(membershipId);
    await removeMember(membershipId);
    if (m) {
      revalidatePath(`/customers/${m.customerId}`);
      revalidatePath(`/groups/${m.groupId}`);
    }
    return { ok: true, message: "Removed from the group" };
  } catch (error) {
    return toActionError(error);
  }
}
