import { LIVE_FLOW } from "@/lib/data";
import { prisma } from "@/lib/db";
import { METHOD } from "@/lib/methods";

export const getFlows = () =>
  prisma.integration.findMany({
    where: LIVE_FLOW,
    include: { fromApplication: { include: { businessArea: true } }, toApplication: { include: { businessArea: true } }, fromExternal: true, toExternal: true, ownerTeam: true },
    orderBy: { createdAt: "asc" },
  });
export type FlowRow = Awaited<ReturnType<typeof getFlows>>[number];

/** The filters of the Integrations page, as its address holds them. */
export const flowFilters = (sp: Record<string, string>) => ({
  focus: sp.focus?.toUpperCase() ?? null,
  area: sp.area?.toUpperCase() ?? "",
  method: sp.method && Object.hasOwn(METHOD, sp.method) ? sp.method : "",
  owner: sp.owner ?? "",
});

export function flowMatches(f: FlowRow, sp: Record<string, string>): boolean {
  const { focus, area, method, owner } = flowFilters(sp);
  const ends = [f.fromApplication, f.toApplication];
  return (
    (!sp.q || [f.fromApplication?.name, f.toApplication?.name, f.fromApplication?.code, f.toApplication?.code, f.fromExternal?.name, f.toExternal?.name, f.dataTags.join(" "), f.description].join("\n").toLowerCase().includes(sp.q.trim().toLowerCase())) &&
    (!focus || ends.some((a) => a?.code.toUpperCase() === focus)) &&
    (!area || ends.some((a) => a?.businessArea.code.toUpperCase() === area)) &&
    (!method || f.method === method) &&
    (!owner || (owner === "-" ? !f.ownerTeam : f.ownerTeam?.name === owner))
  );
}
