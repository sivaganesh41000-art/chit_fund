import "server-only";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getUser, type User } from "@/lib/db";
import type { Role } from "@/lib/rules";
import { can, ForbiddenError, type Permission } from "./permissions";
import { REMEMBER_SECONDS, SESSION_COOKIE, signSessionToken, verifySessionToken, type SessionClaims } from "./token";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export function passwordFingerprint(passwordHash: string) {
  return createHash("sha256").update(passwordHash).digest("base64url").slice(0, 16);
}

/** Sign the user in on this browser (sets the httpOnly session cookie). */
export async function startSession(user: User, remember: boolean) {
  const token = await signSessionToken({ sub: user.id, fp: passwordFingerprint(user.passwordHash), rm: remember });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    // Without "remember me" it is a browser-session cookie.
    ...(remember && { maxAge: REMEMBER_SECONDS }),
  });
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

async function currentClaims(): Promise<SessionClaims | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? verifySessionToken(token) : null;
}

/**
 * The signed-in user, or null. Besides the token signature it checks the user still
 * exists, is active, and has not changed password since signing in — so disabling a
 * user or resetting a password ends their sessions. Memoised per request.
 */
export const getSession = cache(async (): Promise<SessionUser | null> => {
  const claims = await currentClaims();
  if (!claims) return null;
  const user = await getUser(claims.sub, { fresh: true });
  if (!user || !user.active || passwordFingerprint(user.passwordHash) !== claims.fp) return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role };
});

/** For pages and actions: the signed-in user, or off to the login screen. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSession();
  // The route handler clears the stale cookie, then shows the login screen.
  if (!user) redirect("/api/auth/clear");
  return user;
}

/** For server actions: the signed-in user if their role allows `permission`. */
export async function requirePermission(permission: Permission): Promise<SessionUser> {
  const user = await requireUser();
  if (!can(user.role, permission)) throw new ForbiddenError();
  return user;
}

/** Re-issue the cookie after the user changes their own password, keeping "remember me". */
export async function refreshSession(user: User) {
  const claims = await currentClaims();
  await startSession(user, claims?.rm ?? false);
}
