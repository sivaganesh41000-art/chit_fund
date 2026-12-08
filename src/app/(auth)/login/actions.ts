"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { toActionError, type ActionResult } from "@/lib/auth/actions-result";
import { startSession } from "@/lib/auth/session";
import { clientIp, loginChecks, minutesText, recordFailure, recordSuccess, retryAfter } from "@/lib/auth/throttle";
import { safeNextPath } from "@/lib/auth/token";
import { findUserByEmail } from "@/lib/db";

// Compared against when the email is unknown, so a wrong email takes as long as a
// wrong password and nobody can probe which emails have accounts.
const DUMMY_HASH = bcrypt.hashSync("no-such-user-placeholder", 10);

export async function login(_previous: ActionResult, formData: FormData): Promise<ActionResult> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const remember = formData.get("remember") === "on";
  const next = safeNextPath(formData.get("next"));

  if (!email || !password) return { ok: false, error: "Enter your email and password" };

  let user;
  try {
    const checks = loginChecks(email, await clientIp());
    const waitMs = await retryAfter(checks);
    if (waitMs > 0) return { ok: false, error: `Too many wrong attempts. Try again in ${minutesText(waitMs)}.` };

    user = await findUserByEmail(email, { fresh: true });
    const passwordOk = await bcrypt.compare(password, user?.passwordHash || DUMMY_HASH);
    if (!user || !passwordOk) {
      await recordFailure(checks);
      return { ok: false, error: "Email or password is incorrect" };
    }
    if (!user.active) return { ok: false, error: "This account is disabled. Ask the owner to turn it back on." };
    await recordSuccess(checks);
  } catch (error) {
    return toActionError(error);
  }

  await startSession(user, remember);
  redirect(next);
}
