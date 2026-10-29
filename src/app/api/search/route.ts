import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";
import { searchCustomers, type SearchFilter } from "@/lib/services/search";

const FILTERS: SearchFilter[] = ["all", "dues", "multi"];

/** GET /api/search?q=ravi&filter=dues&offset=25 — signed-in users only. */
export async function GET(request: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const params = request.nextUrl.searchParams;
  const q = (params.get("q") ?? "").slice(0, 80);
  const filterParam = params.get("filter") as SearchFilter | null;
  const filter = filterParam && FILTERS.includes(filterParam) ? filterParam : "all";
  const offset = Math.max(0, Math.min(Number(params.get("offset")) || 0, 100_000));

  const page = await searchCustomers({ q, filter, offset });
  return NextResponse.json(page, { headers: { "Cache-Control": "private, no-store" } });
}
