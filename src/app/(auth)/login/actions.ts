"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { toActionError, type ActionResult } from "@/lib/auth/actions-result";
import { startSession } from "@/lib/auth/session";
import { loginThrottle } from "@/lib/auth/throttle";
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

  const waitMs = loginThrottle.retryAfter(email);
  if (waitMs > 0) {
    const minutes = Math.ceil(waitMs / 60_000);
    return { ok: false, error: `Too many wrong attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.` };
  }

  let user;
  try {
    user = await findUserByEmail(email, { fresh: true });
  } catch (error) {
    return toActionError(error);
  }

  const passwordOk = await bcrypt.compare(password, user?.passwordHash || DUMMY_HASH);
  if (!user || !passwordOk) {
    loginThrottle.recordFailure(email);
    return { ok: false, error: "Email or password is incorrect" };
  }
  if (!user.active) return { ok: false, error: "This account is disabled. Ask the owner to turn it back on." };

  loginThrottle.recordSuccess(email);
  await startSession(user, remember);
  redirect(next);
}
