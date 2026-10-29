"use server";

import { revalidatePath } from "next/cache";
import { toActionError, type ActionResult } from "@/lib/auth/actions-result";
import { requireUser } from "@/lib/auth/session";
import { markAllNotificationsRead } from "@/lib/db";

/** Opening the notifications screen clears the bell's badge. */
export async function markAllReadAction(): Promise<ActionResult> {
  try {
    await requireUser();
    const count = await markAllNotificationsRead();
    revalidatePath("/notifications");
    return { ok: true, message: `${count} marked as read` };
  } catch (error) {
    return toActionError(error);
  }
}
