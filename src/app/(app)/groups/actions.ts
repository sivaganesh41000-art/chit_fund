"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError, type ActionResult } from "@/lib/auth/actions-result";
import { requirePermission } from "@/lib/auth/session";
import {
  addMembers,
  createAuction,
  createCustomer,
  createGroup,
  deleteAuction,
  deleteGroup,
  listGroups,
  updateAuction,
  updateGroup,
  type AuctionPatch,
} from "@/lib/db";
import type { CustomerOption } from "@/lib/services/groups";
import type { AuctionInput, CustomerInput, GroupInput } from "@/lib/validation";

type Failure = Extract<ActionResult, { ok: false }>;

/**
 * Re-render the screen the action was called from. Every page here is dynamic and our
 * Airtable cache is cleared on write, so other screens are fresh on the next visit anyway;
 * actions that navigate away (create group) or update the screen themselves (quick-add
 * customer) skip this to save a full re-render.
 */
function refreshGroup(groupId: string) {
  revalidatePath(`/groups/${groupId}`);
}

/** Early check on the wizard's first step so a taken name is caught before picking members. */
export async function checkGroupNameAction(name: string): Promise<ActionResult> {
  try {
    await requirePermission("groups.manage");
    const wanted = name.trim().toLowerCase();
    const clash = (await listGroups()).find((g) => g.name.trim().toLowerCase() === wanted);
    if (clash) return { ok: false, error: `A group named "${clash.name}" already exists`, field: "name" };
    return { ok: true, message: "Name is available" };
  } catch (error) {
    return toActionError(error);
  }
}

export type CreateGroupResult = { ok: true; groupId: string; added: number; warning?: string } | Failure;

export async function createGroupAction(input: { group: GroupInput; memberIds: string[] }): Promise<CreateGroupResult> {
  let groupId: string | undefined;
  try {
    await requirePermission("groups.manage");
    const group = await createGroup(input.group);
    groupId = group.id;
    const added = await addMembers(group.id, input.memberIds, group.startDate);
    return { ok: true, groupId: group.id, added: added.length };
  } catch (error) {
    // The group exists even if adding members failed; send the owner there to retry.
    if (groupId) {
      const reason = toActionError(error);
      return {
        ok: true,
        groupId,
        added: 0,
        warning: `Group created, but members weren't added: ${reason && !reason.ok ? reason.error : "unknown error"}`,
      };
    }
    return toActionError(error) as Failure;
  }
}

export type QuickCustomerResult = { ok: true; customer: CustomerOption } | Failure;

/** "New customer" inside the member picker: name, phone and area are enough to start. */
export async function quickCreateCustomerAction(input: CustomerInput): Promise<QuickCustomerResult> {
  try {
    await requirePermission("customers.manage");
    const c = await createCustomer(input);
    return { ok: true, customer: { id: c.id, name: c.name, phone: c.phone, area: c.area, groups: [] } };
  } catch (error) {
    return toActionError(error) as Failure;
  }
}

export async function addMembersAction(groupId: string, customerIds: string[]): Promise<ActionResult> {
  try {
    await requirePermission("customers.manage");
    const added = await addMembers(groupId, customerIds);
    refreshGroup(groupId);
    return { ok: true, message: `${added.length} member${added.length === 1 ? "" : "s"} added` };
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateGroupAction(groupId: string, patch: Partial<GroupInput>): Promise<ActionResult> {
  try {
    await requirePermission("groups.manage");
    const group = await updateGroup(groupId, patch);
    refreshGroup(groupId);
    return { ok: true, message: `${group.name} saved` };
  } catch (error) {
    return toActionError(error);
  }
}

/** Owner enters the result after each monthly auction; they are saved as "entered by". */
export async function createAuctionAction(input: Omit<AuctionInput, "enteredById">): Promise<ActionResult> {
  try {
    const me = await requirePermission("auctions.manage");
    const auction = await createAuction({ ...input, enteredById: me.id });
    refreshGroup(auction.groupId);
    return { ok: true, message: `Month ${auction.monthNo} result saved` };
  } catch (error) {
    return toActionError(error);
  }
}

/** Only the owner can correct or remove a saved auction result. */
export async function updateAuctionAction(auctionId: string, patch: AuctionPatch): Promise<ActionResult> {
  try {
    await requirePermission("auctions.manage");
    const auction = await updateAuction(auctionId, patch);
    refreshGroup(auction.groupId);
    return { ok: true, message: `Month ${auction.monthNo} result updated` };
  } catch (error) {
    return toActionError(error);
  }
}

export async function deleteAuctionAction(auctionId: string): Promise<ActionResult> {
  try {
    await requirePermission("auctions.manage");
    const auction = await deleteAuction(auctionId);
    refreshGroup(auction.groupId);
    return { ok: true, message: `Month ${auction.monthNo} result deleted` };
  } catch (error) {
    return toActionError(error);
  }
}

/** Deletes the group and all its payments, auctions and members; owner only, name-confirmed. */
export async function deleteGroupAction(groupId: string, confirmName: string): Promise<ActionResult> {
  try {
    await requirePermission("groups.manage");
    await deleteGroup(groupId, confirmName);
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath("/groups");
  redirect("/groups?deleted=1");
}
