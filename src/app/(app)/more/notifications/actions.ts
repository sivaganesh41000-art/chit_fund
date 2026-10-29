"use server";

import { revalidatePath } from "next/cache";
import { toActionError, type ActionResult } from "@/lib/auth/actions-result";
import { requirePermission } from "@/lib/auth/session";
import { runOverdueCheck, sendTestEmail, type RunResult } from "@/lib/notify/run";

type Failure = Extract<ActionResult, { ok: false }>;

export async function sendTestEmailAction(): Promise<ActionResult> {
  try {
    const me = await requirePermission("settings.manage");
    const { to } = await sendTestEmail(me.name);
    return { ok: true, message: `Test email sent to ${to.join(", ")}` };
  } catch (error) {
    return toActionError(error);
  }
}

/** Same as the 9 AM cron. Safe to press again: nothing is sent twice in a day. */
export async function runOverdueCheckAction(): Promise<{ ok: true; result: RunResult } | Failure> {
  try {
    await requirePermission("settings.manage");
    const result = await runOverdueCheck();
    revalidatePath("/more/notifications");
    return { ok: true, result };
  } catch (error) {
    return toActionError(error) as Failure;
  }
}
