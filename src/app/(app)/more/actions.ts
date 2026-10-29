"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError, type ActionResult } from "@/lib/auth/actions-result";
import { endSession, refreshSession, requireUser } from "@/lib/auth/session";
import { getUser, setUserPassword, updateUser, verifyPassword } from "@/lib/db";

export async function changePasswordAction(_previous: ActionResult, formData: FormData): Promise<ActionResult> {
  try {
    const me = await requireUser();
    const current = String(formData.get("current") ?? "");
    const next = String(formData.get("next") ?? "");
    const confirm = String(formData.get("confirm") ?? "");

    const user = await getUser(me.id);
    if (!user || !(await verifyPassword(user, current))) {
      return { ok: false, error: "Your current password is incorrect", field: "current" };
    }
    if (next.length < 8) return { ok: false, error: "New password must be at least 8 characters", field: "next" };
    if (next !== confirm) return { ok: false, error: "The new passwords don't match", field: "confirm" };
    if (next === current) return { ok: false, error: "Choose a password different from the current one", field: "next" };

    await setUserPassword(me.id, next);
    // Other devices are signed out by the new password; keep this one signed in.
    const updated = await getUser(me.id);
    if (updated) await refreshSession(updated);
    return { ok: true, message: "Password changed. Other devices have been signed out." };
  } catch (error) {
    return toActionError(error);
  }
}

/** Your own name and sign-in email. Changing the email needs your password. */
export async function updateProfileAction(_previous: ActionResult, formData: FormData): Promise<ActionResult> {
  try {
    const me = await requireUser();
    const name = String(formData.get("name") ?? "").trim();
    const email = String(formData.get("email") ?? "").trim().toLowerCase();
    const password = String(formData.get("password") ?? "");

    const user = await getUser(me.id);
    if (!user) return { ok: false, error: "User not found" };
    const emailChanged = email !== user.email;
    if (emailChanged && !(await verifyPassword(user, password))) {
      return { ok: false, error: password ? "Your password is incorrect" : "Enter your password to change your email", field: "password" };
    }
    if (name === user.name && !emailChanged) return { ok: true, message: "Nothing to change" };

    await updateUser(me.id, { name, ...(emailChanged && { email }) });
    revalidatePath("/", "layout");
    return { ok: true, message: emailChanged ? `Saved. Sign in with ${email} from now on.` : "Profile saved" };
  } catch (error) {
    return toActionError(error);
  }
}

export async function logoutAction() {
  await endSession();
  redirect("/login");
}
