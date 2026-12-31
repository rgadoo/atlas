import type { NextRequest } from "next/server";
import { getToday } from "@/lib/data";
import { csv } from "@/lib/facts/query";
import { flowMatches, getFlows } from "@/lib/flows";
import { plainParams } from "@/lib/format";
import { METHOD } from "@/lib/methods";
import { outage, type Hit } from "@/lib/outage";

/** The connections the Integrations page shows, or (?down=CODE) what stops when one app does, as a file for Excel. */
export async function GET(request: NextRequest) {
  const today = await getToday();
  const sp = plainParams(Object.fromEntries(request.nextUrl.searchParams));
  let name = "integrations";
  let lines: string[][];
  if (sp.down) {
    const found = await outage(sp.down);
    if (!found) return new Response("No such application.", { status: 404 });
    name = `if-${found.app.code.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-goes-down`;
    const row = (what: string) => (x: Hit) => [what, x.name, x.code ?? "Outside system", x.tier ? String(x.tier) : "", x.how, x.through ?? "", x.contact?.name ?? "", x.contact?.phone ?? "", x.contact?.email ?? ""];
    lines = [["What stops", "System", "Code", "Tier", "How", "Through", "Who to ask", "Phone", "Email"], ...found.receives.map(row("Stops getting data from it")), ...found.sends.map(row("Can no longer send to it"))];
  } else {
    const flows = (await getFlows()).filter((f) => flowMatches(f, sp));
    lines = [
      ["From", "To", "Method", "Frequency", "Data", "Owner"],
      ...flows.map((f) => [f.fromApplication?.name ?? f.fromExternal?.name ?? "", f.toApplication?.name ?? f.toExternal?.name ?? "", METHOD[f.method] ?? f.method, f.frequency, f.dataTags.join("; "), f.ownerTeam?.name ?? "Unowned"]),
    ];
  }
  return new Response(csv(lines), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}-${today.toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" },
  });
}
