import type { NextRequest } from "next/server";
import { getThings } from "@/lib/data";
import { suggest } from "@/lib/suggest";

/** What the search box offers for the words typed so far. */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.replace(/\u0000/g, "").trim() ?? "";
  const found = q ? suggest(await getThings(), q) : [];
  return Response.json(found.map(({ kind, name, sub, href }) => ({ kind, name, sub, href })), { headers: { "cache-control": "no-store" } });
}
