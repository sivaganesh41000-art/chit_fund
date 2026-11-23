import { jwtVerify, SignJWT } from "jose";

/**
 * Session tokens: a signed JWT in an httpOnly cookie. This file must stay
 * edge-safe (no Node APIs, no database) because the middleware imports it.
 */

export const SESSION_COOKIE = "cf_session";

/** "Remember me" keeps you signed in for 30 days; otherwise 12 hours / until the browser closes. */
export const REMEMBER_SECONDS = 30 * 24 * 60 * 60;
export const SHORT_SECONDS = 12 * 60 * 60;

const DEV_SECRET = "chitfund-development-only-secret-never-use-in-production";

export function secretKey() {
  const secret = process.env.AUTH_SECRET;
  if (secret && secret.length >= 32) return new TextEncoder().encode(secret);
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET is missing or shorter than 32 characters");
  }
  return new TextEncoder().encode(DEV_SECRET);
}

export interface SessionClaims {
  /** User record id */
  sub: string;
  /** Fingerprint of the user's password hash: changing the password ends old sessions. */
  fp: string;
  /** Whether "remember me" was ticked (kept when the token is re-issued). */
  rm: boolean;
}

export async function signSessionToken(claims: SessionClaims) {
  const maxAge = claims.rm ? REMEMBER_SECONDS : SHORT_SECONDS;
  return new SignJWT({ fp: claims.fp, rm: claims.rm })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(`${maxAge}s`)
    .sign(secretKey());
}

/** Returns the claims if the token is genuine and unexpired, otherwise null. */
export async function verifySessionToken(token: string): Promise<SessionClaims | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    if (typeof payload.sub !== "string" || typeof payload.fp !== "string") return null;
    return { sub: payload.sub, fp: payload.fp, rm: payload.rm === true };
  } catch {
    return null;
  }
}

/** Only allow same-site relative redirects after login ("/groups", not "//evil.com"). */
export function safeNextPath(next: unknown) {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return "/";
  }
  return next.startsWith("/login") ? "/" : next;
}
