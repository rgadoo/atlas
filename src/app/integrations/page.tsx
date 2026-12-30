import Link from "next/link";
import { connection } from "next/server";
import { isAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { getVocab, LIVE_FLOW } from "@/lib/data";
import { appHref, plainParams, plural } from "@/lib/format";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/ui";
import { AdminEditLink } from "@/components/admin-edit";

const METHOD: Record<string, string> = { rest_api: "REST API", file: "File", sftp: "SFTP", database_link: "DB link", message_queue: "Queue", other: "Other" };
const METHOD_COLOR: Record<string, string> = { rest_api: "var(--color-good)", file: "var(--color-watch)", sftp: "var(--color-accent-ink)", database_link: "var(--color-critical)", message_queue: "#b392ff", other: "#8a93a3" };

export default async function IntegrationsPage({ searchParams }: PageProps<"/integrations">) {
  await connection();
  const [v, admin] = await Promise.all([getVocab(), isAdmin()]);
  const sp = plainParams(await searchParams);
  const focus = sp.focus?.toUpperCase() ?? null;
  const fArea = sp.area?.toUpperCase() ?? "";
  const fMethod = sp.method && Object.hasOwn(METHOD, sp.method) ? sp.method : "";
  const fOwner = sp.owner ?? "";
  const flows = await prisma.integration.findMany({
    where: LIVE_FLOW,
    include: { fromApplication: { include: { businessArea: true } }, toApplication: { include: { businessArea: true } }, fromExternal: true, toExternal: true, ownerTeam: true },
    orderBy: { createdAt: "asc" },
  });
  const node = (app: { code: string; name: string } | null, ext: { name: string } | null) =>
    app ? { key: `a:${app.code}`, label: app.name, code: app.code, external: false } : { key: `x:${ext!.name}`, label: ext!.name, code: null, external: true };
  const rows = flows.map((f) => ({ f, from: node(f.fromApplication, f.fromExternal), to: node(f.toApplication, f.toExternal) }));
  const lefts = [...new Map(rows.map((r) => [r.from.key, r.from])).values()];
  const rights = [...new Map(rows.map((r) => [r.to.key, r.to])).values()];
  const rowH = 34;
  const H = Math.max(lefts.length, rights.length) * rowH + 20;
  const W = 900;
  const ly = (k: string) => 20 + lefts.findIndex((n) => n.key === k) * rowH + (H - 20 - lefts.length * rowH) / 2;
  const ry = (k: string) => 20 + rights.findIndex((n) => n.key === k) * rowH + (H - 20 - rights.length * rowH) / 2;
  // A flow shows (and stays bright on the map) when it matches every filter.
  const hit = (r: (typeof rows)[number]) =>
    (!focus || r.from.code?.toUpperCase() === focus || r.to.code?.toUpperCase() === focus) &&
    (!fArea || [r.f.fromApplication, r.f.toApplication].some((a) => a?.businessArea.code.toUpperCase() === fArea)) &&
    (!fMethod || r.f.method === fMethod) &&
    (!fOwner || (fOwner === "-" ? !r.f.ownerTeam : r.f.ownerTeam?.name === fOwner));
  const filtering = !!(focus || fArea || fMethod || fOwner);
  const appOptions = [...new Map(rows.flatMap((r) => [r.from, r.to]).filter((n) => n.code).map((n) => [n.code!, n])).values()]
    .sort((x, y) => x.label.localeCompare(y.label))
    .map((n) => ({ value: n.code!, label: `${n.label} (${n.code})`, count: rows.filter((r) => r.from.code === n.code || r.to.code === n.code).length }));
  const areaOptions = [...new Map(flows.flatMap((f) => [f.fromApplication?.businessArea, f.toApplication?.businessArea]).filter((a) => !!a).map((a) => [a!.code, a!])).values()]
    .sort((x, y) => x.name.localeCompare(y.name))
    .map((a) => ({ value: a.code, label: a.name }));
  const ownerOptions = [
    ...[...new Set(flows.map((f) => f.ownerTeam?.name).filter((t): t is string => !!t))].sort().map((t) => ({ value: t, label: t })),
    ...(flows.some((f) => !f.ownerTeam) ? [{ value: "-", label: "Unowned" }] : []),
  ];
  const externals = new Set(rows.flatMap((r) => [r.from, r.to]).filter((n) => n.external).map((n) => n.key)).size;
  const methods = [...new Set(flows.map((f) => f.method))];

  return (
    <div>
      <PageHeader
        eyebrow={v.integrations}
        title="How data moves"
        sub={flows.length ? `${flows.length} flows between apps and ${externals} outside systems. Senders on the left, receivers on the right.` : "Which apps send data to which, and how."}
        right={<AdminEditLink href="/integrations/new" label="+ Add an integration" />}
      />
      {flows.length > 0 && (
        <FilterBar
          params={sp}
          filters={[
            { key: "focus", label: v.application, options: appOptions, value: appOptions.find((o) => o.value.toUpperCase() === focus)?.value ?? sp.focus ?? "" },
            { key: "area", label: v.businessArea, options: areaOptions, value: areaOptions.find((o) => o.value.toUpperCase() === fArea)?.value ?? sp.area ?? "" },
            { key: "method", label: "Method", options: Object.entries(METHOD).filter(([m]) => methods.includes(m as never)).map(([value, label]) => ({ value, label, count: flows.filter((f) => f.method === value).length })), value: fMethod },
            { key: "owner", label: "Owner", options: ownerOptions, value: fOwner },
          ]}
          shown={`${plural(rows.filter(hit).length, "flow")} of ${rows.length}`}
        />
      )}
      {flows.length === 0 ? (
        <section className="rounded-[14px] border border-dashed border-line-2 px-6 py-12 text-center">
          <h2 className="text-[17px] font-semibold">No integrations recorded yet</h2>
          <p className="mx-auto mt-2 max-w-[520px] text-[14px] leading-relaxed text-mute">
            Once flows between apps and outside systems are recorded, this page draws them as a map: senders on the left, receivers on the right, coloured by how the data travels.
          </p>
        </section>
      ) : (
        <>
          <section className="panel mb-5 overflow-x-auto p-5">
            <div className="mb-3 flex flex-wrap gap-4 text-[12.5px] text-mute">
              {methods.map((m) => (
                <span key={m} className="flex items-center gap-1.5"><span className="h-0.5 w-5" style={{ background: METHOD_COLOR[m] }} />{METHOD[m]}</span>
              ))}
              <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm border border-dashed border-faint" />Outside system</span>
            </div>
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[760px]" style={{ height: H }}>
              {rows.map((r) => {
                const y1 = ly(r.from.key), y2 = ry(r.to.key);
                const on = hit(r);
                return (
                  <path key={r.f.id} d={`M 250 ${y1} C 450 ${y1}, 450 ${y2}, 650 ${y2}`} fill="none" stroke={METHOD_COLOR[r.f.method]} strokeWidth={on ? 2 : 1} opacity={on ? 0.85 : 0.12}>
                    <title>{`${r.from.label} → ${r.to.label} · ${METHOD[r.f.method]} · ${r.f.frequency}`}</title>
                  </path>
                );
              })}
              {[...lefts.map((n) => ({ n, x: 0, y: ly(n.key), side: "l" })), ...rights.map((n) => ({ n, x: 650, y: ry(n.key), side: "r" }))].map(({ n, x, y, side }) => {
                const dim = filtering && !rows.some((r) => hit(r) && (side === "l" ? r.from.key === n.key : r.to.key === n.key));
                const body = (
                  <g opacity={dim ? 0.3 : 1}>
                    <rect x={x} y={y - 13} width={250} height={26} rx={8} fill={n.external ? "var(--color-bg)" : "var(--color-raise)"} stroke={n.external ? "var(--color-na)" : "var(--color-line-2)"} strokeDasharray={n.external ? "4 3" : undefined} />
                    {n.code && <text x={x + 10} y={y + 4} fontSize="10.5" fontFamily="var(--font-geist-mono)" fill="var(--color-code-ink)">{n.code}</text>}
                    <text x={x + (n.code ? 50 : 10)} y={y + 4} fontSize="12.5" fill="var(--color-ink)">{n.label.length > 26 ? `${n.label.slice(0, 25)}…` : n.label}</text>
                  </g>
                );
                return n.code ? <Link key={`${side}${n.key}`} href={`/integrations?${new URLSearchParams({ ...sp, focus: n.code })}`} aria-label={`Show flows for ${n.label}`}>{body}</Link> : <g key={`${side}${n.key}`}>{body}</g>;
              })}
            </svg>
          </section>
          <section className="panel overflow-x-auto p-5">
            <h2 className="mb-3 text-[17px] font-semibold">{filtering ? "Matching flows" : "All flows"}</h2>
            {!rows.some(hit) && <p className="text-[13.5px] text-mute">No flows match these filters.</p>}
            <table className="w-full min-w-[640px] text-left text-[13.5px]">
              <thead className="lbl">
                <tr className="border-b border-line">
                  <th className="w-[26%] py-2 pr-3 font-normal">From</th>
                  <th className="w-[26%] pr-3 font-normal">To</th>
                  <th className="pr-3 font-normal whitespace-nowrap">Method</th>
                  <th className="pr-3 font-normal whitespace-nowrap">Frequency</th>
                  <th className="pr-3 font-normal">Data</th>
                  <th className="font-normal whitespace-nowrap">Owner</th>
                  {admin && <th aria-label="Change" />}
                </tr>
              </thead>
              <tbody>
                {rows.filter(hit).map(({ f, from, to }) => (
                  <tr key={f.id} className="border-b border-line last:border-0">
                    <td className="py-2.5 pr-3">{from.code ? <Link className="hover:text-accent-ink" href={appHref(from.code)}>{from.label}</Link> : <span className="text-mute">{from.label}</span>}</td>
                    <td className="pr-3">{to.code ? <Link className="hover:text-accent-ink" href={appHref(to.code)}>{to.label}</Link> : <span className="text-mute">{to.label}</span>}</td>
                    <td className="pr-3 whitespace-nowrap"><span className="flex items-center gap-1.5"><span className="dot" style={{ background: METHOD_COLOR[f.method] }} />{METHOD[f.method]}</span></td>
                    <td className="pr-3 whitespace-nowrap text-ink-2">{f.frequency || "—"}</td>
                    <td className="pr-3 text-ink-2">{f.dataTags.join(", ") || "—"}</td>
                    <td className="text-ink-2">{f.ownerTeam?.name ?? <span className="text-watch">Unowned</span>}</td>
                    {admin && <td className="pl-3 text-right"><Link className="link" href={`/integrations/${f.id}`}>Edit</Link></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
