"use server";

import { revalidatePath } from "next/cache";
import { toActionError, type ActionResult } from "@/lib/auth/actions-result";
import { requirePermission } from "@/lib/auth/session";
import { createUser, getUser, setUserPassword, updateUser } from "@/lib/db";
import { ROLES, type Role } from "@/lib/rules";

function refresh() {
  revalidatePath("/more/users");
  revalidatePath("/more");
}

function readRole(value: FormDataEntryValue | null): Role {
  return ROLES.includes(value as Role) ? (value as Role) : "Collector";
}

export async function addUserAction(_previous: ActionResult, formData: FormData): Promise<ActionResult> {
  try {
    await requirePermission("users.manage");
    const user = await createUser({
      name: String(formData.get("name") ?? ""),
      email: String(formData.get("email") ?? ""),
      password: String(formData.get("password") ?? ""),
      role: readRole(formData.get("role")),
      notifyByEmail: formData.get("notifyByEmail") === "on",
    });
    refresh();
    return { ok: true, message: `${user.name} can now sign in as ${user.role}` };
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateUserAction(_previous: ActionResult, formData: FormData): Promise<ActionResult> {
  try {
    const me = await requirePermission("users.manage");
    const id = String(formData.get("id") ?? "");
    const notifyByEmail = formData.get("notifyByEmail") === "on";
    // Name and email are only changed when the form sends them; anyone can fix their own.
    const name = formData.get("name");
    const email = formData.get("email");
    const details = {
      ...(name !== null && { name: String(name) }),
      ...(email !== null && { email: String(email) }),
    };
    // Nobody can demote or disable themselves (prevents locking the owner out).
    const patch =
      id === me.id
        ? { ...details, notifyByEmail }
        : { ...details, role: readRole(formData.get("role")), active: formData.get("active") === "on", notifyByEmail };
    const user = await updateUser(id, patch);
    refresh();
    return { ok: true, message: `${user.name} updated` };
  } catch (error) {
    return toActionError(error);
  }
}

export async function resetPasswordAction(_previous: ActionResult, formData: FormData): Promise<ActionResult> {
  try {
    const me = await requirePermission("users.manage");
    const id = String(formData.get("id") ?? "");
    if (id === me.id) return { ok: false, error: "Use “Change password” on the More screen for your own account" };
    const user = await getUser(id, { fresh: true });
    if (!user) return { ok: false, error: "User not found" };
    await setUserPassword(id, String(formData.get("password") ?? ""));
    refresh();
    return { ok: true, message: `${user.name}'s password was reset and they were signed out everywhere` };
  } catch (error) {
    return toActionError(error);
  }
}
