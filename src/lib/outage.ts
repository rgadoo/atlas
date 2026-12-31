import { firstContact } from "@/lib/attention";
import { getPortfolio, LIVE_FLOW } from "@/lib/data";
import { prisma } from "@/lib/db";
import { cutOff, impact, isLive, type Affected } from "@/lib/impact";
import { METHOD } from "@/lib/methods";

export interface Hit {
  key: string;
  name: string;
  /** null for an outside system. */
  code: string | null;
  tier: number | null;
  how: string;
  live: boolean;
  /** The system it gets the data through, when not straight from the one that is down. */
  through: string | null;
  contact: { name: string; personId: string | null; email: string | null; phone: string | null } | null;
}

/** What stops when an app goes down, by what is recorded: who gets its data, and who sends to it. */
export async function outage(code: string): Promise<{ app: { code: string; name: string }; receives: Hit[]; sends: Hit[] } | null> {
  const end = { select: { code: true } }, ext = { select: { name: true } };
  const [apps, rows] = await Promise.all([getPortfolio(), prisma.integration.findMany({ where: LIVE_FLOW, include: { fromApplication: end, toApplication: end, fromExternal: ext, toExternal: ext } })]);
  const app = apps.find((a) => a.code.toUpperCase() === code.toUpperCase());
  if (!app) return null;
  const key = (a: { code: string } | null, x: { name: string } | null) => (a ? a.code : `x:${x?.name ?? "Unknown"}`);
  const flows = rows
    .map((f) => ({ from: key(f.fromApplication, f.fromExternal), to: key(f.toApplication, f.toExternal), how: [METHOD[f.method], f.frequency.toLowerCase()].filter(Boolean).join(", ") }))
    // Where two systems are joined twice, the live connection is the one worth naming.
    .sort((a, b) => Number(isLive(b)) - Number(isLive(a)));
  const byCode = new Map(apps.map((a) => [a.code, a]));
  const name = (k: string) => (k.startsWith("x:") ? k.slice(2) : (byCode.get(k)?.name ?? k));
  const person = (a?: (typeof apps)[number]): Hit["contact"] => {
    const p = a && firstContact(a);
    return p ? { name: p.name, personId: p.personId, email: p.email ?? null, phone: p.phone ?? null } : null;
  };
  const read = (list: Affected[]): Hit[] =>
    [...list]
      .sort((a, b) => a.steps - b.steps || Number(isLive(b)) - Number(isLive(a)) || (byCode.get(a.key)?.tier ?? 9) - (byCode.get(b.key)?.tier ?? 9) || name(a.key).localeCompare(name(b.key)))
      .map((x) => {
        const a = byCode.get(x.key);
        return { key: x.key, name: name(x.key), code: a?.code ?? null, tier: a?.tier ?? null, how: x.how, live: isLive(x), through: x.steps > 1 ? name(x.via) : null, contact: person(a) };
      });
  return { app, receives: read(impact(flows, app.code)), sends: read(cutOff(flows, app.code)) };
}
