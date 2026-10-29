import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth/token";

/** Reachable without signing in. */
// /api/cron checks its own secret (CRON_SECRET) instead of a login.
const PUBLIC_PATHS = ["/login", "/api/auth/clear", "/api/cron", "/offline.html", "/sw.js", "/manifest.webmanifest"];

/**
 * First line of defence: no valid session token → login screen (or 401 for APIs).
 * Pages and actions then run the full check (user active, password unchanged, role).
 */
export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next();

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (token && (await verifySessionToken(token))) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  const login = new URL("/login", request.url);
  if (pathname !== "/") login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|icons/|fonts/|favicon.ico).*)"],
};
