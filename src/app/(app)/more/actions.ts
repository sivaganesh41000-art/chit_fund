"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError, type ActionResult } from "@/lib/auth/actions-result";
import { checkPasswordOtp, clearPasswordOtp, issuePasswordOtp, OTP_MINUTES } from "@/lib/auth/otp";
import { passwordOtpEmail } from "@/lib/notify/emails";
import { describeSendError, getMailer } from "@/lib/notify/mailer";
import { endSession, refreshSession, requireUser } from "@/lib/auth/session";
import { getUser, setUserPassword, updateUser, verifyPassword } from "@/lib/db";

/**
 * Changing a password takes two steps: "send" checks the passwords and emails a code to the
 * owner's Gmail; "confirm" checks the code and saves the new password.
 */
export async function changePasswordAction(_previous: ActionResult, formData: FormData): Promise<ActionResult> {
  try {
    const me = await requireUser();
    const intent = String(formData.get("intent") ?? "confirm");
    const current = String(formData.get("current") ?? "");
    const next = String(formData.get("next") ?? "");
    const confirm = String(formData.get("confirm") ?? "");

    const user = await getUser(me.id, { fresh: true });
    if (!user || !(await verifyPassword(user, current))) {
      return { ok: false, error: "Your current password is incorrect", field: "current" };
    }
    if (next.length < 8) return { ok: false, error: "New password must be at least 8 characters", field: "next" };
    if (next !== confirm) return { ok: false, error: "The new passwords don't match", field: "confirm" };
    if (next === current) return { ok: false, error: "Choose a password different from the current one", field: "next" };

    if (intent === "send") {
      const ownerEmail = process.env.OWNER_NOTIFY_EMAIL?.trim();
      const mailer = getMailer();
      if (!ownerEmail || !mailer) {
        if (process.env.NODE_ENV === "production") {
          return { ok: false, error: "The owner's email isn't set up, so a code can't be sent." };
        }
        // Local development without Gmail: print the code instead of emailing it.
        console.info(`[dev] password change code: ${await issuePasswordOtp(me.id)}`);
        return { ok: true, message: "code-sent" };
      }
      const code = await issuePasswordOtp(me.id);
      try {
        await mailer.send([ownerEmail], passwordOtpEmail({ code, who: user.name, minutes: OTP_MINUTES }));
      } catch (error) {
        return { ok: false, error: describeSendError(error) };
      }
      return { ok: true, message: "code-sent" };
    }

    const checked = await checkPasswordOtp(me.id, String(formData.get("code") ?? ""));
    if (!checked.ok) return { ok: false, error: checked.error, field: "code" };
    await clearPasswordOtp();

    await setUserPassword(me.id, next);
    // Other devices are signed out by the new password; keep this one signed in.
    const updated = await getUser(me.id, { fresh: true });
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

    const user = await getUser(me.id, { fresh: true });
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
