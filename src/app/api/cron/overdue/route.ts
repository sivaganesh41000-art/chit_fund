import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { pruneAttempts } from "@/lib/db/login-attempts";
import { runOverdueCheck } from "@/lib/notify/run";

export const dynamic = "force-dynamic";
// Gmail takes ~1s per email; give the daily run room on Vercel.
export const maxDuration = 60;

function authorized(request: NextRequest, secret: string) {
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

/**
 * The daily overdue check. Vercel Cron calls it at 03:30 UTC (9:00 AM IST, see vercel.json)
 * and sends `Authorization: Bearer <CRON_SECRET>` automatically; any other scheduler must
 * send the same header. Running it twice in a day never sends the same email twice.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (!authorized(request, secret)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const result = await runOverdueCheck();
    // Housekeeping: forget wrong-password counters older than a day.
    await pruneAttempts(Date.now() - 24 * 60 * 60 * 1000).catch((error) => console.error("Pruning login attempts failed", error));
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Daily overdue check failed", error);
    return NextResponse.json({ error: "The overdue check failed. See the server logs." }, { status: 500 });
  }
}
