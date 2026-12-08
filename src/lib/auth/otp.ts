import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { recordFailure, recordSuccess, retryAfter, RULES, type Check } from "./throttle";
import { secretKey } from "./token";

/**
 * One-time codes for changing a password. The code is emailed to the owner; we keep
 * only a keyed hash of it (plus the user and an expiry) in a signed, httpOnly cookie,
 * so nothing needs to be stored in the database.
 */
export const PASSWORD_OTP_COOKIE = "cf_pw_otp";
export const OTP_MINUTES = 10;

function digest(userId: string, code: string) {
  return createHmac("sha256", secretKey()).update(`pw-otp:${userId}:${code}`).digest("hex");
}

/** Make a code, remember its hash in the cookie, and return the code to email. */
export async function issuePasswordOtp(userId: string) {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const token = await new SignJWT({ h: digest(userId, code) })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${OTP_MINUTES}m`)
    .sign(secretKey());
  (await cookies()).set(PASSWORD_OTP_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: OTP_MINUTES * 60,
  });
  return code;
}

export type OtpCheck = { ok: true } | { ok: false; error: string };

/** Check what was typed. 5 wrong tries lock it for 15 minutes; a used code can't be reused. */
export async function checkPasswordOtp(userId: string, typed: string): Promise<OtpCheck> {
  const checks: Check[] = [{ rule: RULES.otp, value: userId }];
  if ((await retryAfter(checks)) > 0) {
    return { ok: false, error: "Too many wrong codes. Try again in 15 minutes." };
  }
  const token = (await cookies()).get(PASSWORD_OTP_COOKIE)?.value;
  if (!token) return { ok: false, error: "Send a new code first" };

  let stored: string | undefined;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    if (payload.sub === userId && typeof payload.h === "string") stored = payload.h;
  } catch {
    return { ok: false, error: "That code has expired. Send a new one." };
  }

  const code = typed.replace(/\s+/g, "");
  const given = Buffer.from(digest(userId, code));
  const expected = Buffer.from(stored ?? "");
  if (!stored || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    await recordFailure(checks);
    return { ok: false, error: "Incorrect code" };
  }
  await recordSuccess(checks);
  return { ok: true };
}

export async function clearPasswordOtp() {
  (await cookies()).delete(PASSWORD_OTP_COOKIE);
}
