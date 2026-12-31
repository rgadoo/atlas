import { pageTitle } from "@/lib/title";
import Link from "next/link";
import { isAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { ActionForm, ConfirmButton } from "@/components/form-kit";
import { INPUT } from "@/components/fields";
import { closePositionAction, fillPositionAction, renamePositionAction } from "./actions";
import { getPortfolio, getPositions, getShell, getVocab } from "@/lib/data";
import { Avatar, Empty, PageHeader } from "@/components/ui";
import { AdminEditLink } from "@/components/admin-edit";
import { appHref, plainParams, plural } from "@/lib/format";
import { tierText } from "@/lib/contacts";
import { FilterBar } from "@/components/filter-bar";
import { lower, roleLabel } from "@/lib/vocab";
import type { AppSummary } from "@/lib/portfolio";

interface Card {
  id: string;
  name: string;
  initials: string;
  title: string | null;
  team: string | null;
  apps: AppSummary[];
  roles: Set<string>;
}

const ROLES = ["business_owner", "dev_manager", "support", "custodian", "principal_architect", "developer", "dba", "analyst", "other"];

export const generateMetadata = pageTitle((v) => v.people);

export default async function PeoplePage({ searchParams }: PageProps<"/people">) {
  const sp = plainParams(await searchParams);
  const [apps, allPositions, shell, v, admin] = await Promise.all([getPortfolio(), getPositions(), getShell(), getVocab(), isAdmin()]);
  // People no app names yet, so someone just added is never lost; and, while editing, those who left.
  const offApps = await prisma.person.findMany({ where: { OR: [{ assignments: { none: { application: { archivedAt: null } } }, isActive: true }, ...(admin ? [{ isActive: false }] : [])] }, include: { team: true }, orderBy: { fullName: "asc" } });

  // Filters: which apps count (area, one app), which roles count, then which people show (team, name).
  const fArea = sp.area?.toUpperCase() ?? "";
  const fApp = sp.app?.toUpperCase() ?? "";
  const fRole = ROLES.includes(sp.role ?? "") ? sp.role! : "";
  const fTeam = sp.team ?? "";
  const q = (sp.q ?? "").trim().toLowerCase();
  const inArea = apps.filter((a) => !fArea || a.area.code.toUpperCase() === fArea);
  const scoped = inArea.filter((a) => !fApp || a.code.toUpperCase() === fApp);
  const filtered = !!(fArea || fApp || fRole || fTeam || q);

  const cards = new Map<string, Card>();
  for (const a of scoped)
    for (const p of a.people.filter((x) => !x.open && (!fRole || x.role === fRole))) {
      const c = cards.get(p.personId!) ?? { id: p.personId!, name: p.name, initials: p.initials, title: p.jobTitle, team: p.teamName, apps: [], roles: new Set() };
      if (!c.apps.includes(a)) c.apps.push(a);
      c.roles.add(p.role);
      cards.set(p.personId!, c);
    }
  const pickable = admin && allPositions.length ? await prisma.person.findMany({ where: { isActive: true }, select: { id: true, fullName: true }, orderBy: { fullName: "asc" } }) : [];
  const everyone = new Set(apps.flatMap((a) => a.people.filter((p) => !p.open).map((p) => p.personId))).size;
  const all = [...cards.values()]
    .filter((c) => (!fTeam || c.team === fTeam) && (!q || c.name.toLowerCase().includes(q) || (c.title ?? "").toLowerCase().includes(q)))
    .sort((a, b) => b.apps.length - a.apps.length);
  const scopedCodes = new Set(scoped.map((a) => a.code));
  const positions = filtered
    ? allPositions
        .map((p) => ({ ...p, assignments: p.assignments.filter((x) => scopedCodes.has(x.application.code)) }))
        .filter((p) => p.assignments.length > 0 && (!fRole || scoped.some((a) => a.people.some((x) => x.positionId === p.id && x.role === fRole))) && (!q || p.title.toLowerCase().includes(q)))
    : allPositions;

  // Options, each with how many people it would show.
  const peopleIn = (list: typeof apps) => new Set(list.flatMap((a) => a.people.filter((p) => !p.open).map((p) => p.personId))).size;
  const areaOptions = [...new Map(apps.map((a) => [a.area.code, a.area])).values()]
    .sort((x, y) => x.name.localeCompare(y.name))
    .map((ar) => ({ value: ar.code, label: ar.name, count: peopleIn(apps.filter((a) => a.area.code === ar.code)) }));
  const appOptions = [...inArea].sort((x, y) => x.name.localeCompare(y.name)).map((a) => ({ value: a.code, label: `${a.name} (${a.code})` }));
  const roleOptions = ROLES.map((r) => ({ value: r, label: roleLabel(v, r), count: new Set(scoped.flatMap((a) => a.people.filter((p) => !p.open && p.role === r).map((p) => p.personId))).size })).filter(
    (o) => o.count > 0 || o.value === fRole,
  );
  const teamOptions = [...new Set(apps.flatMap((a) => a.people.map((p) => p.teamName)).filter((t): t is string => !!t))].sort().map((t) => ({ value: t, label: t }));
  const builders = all.filter((c) => c.roles.has("developer"));
  const leaders = all.filter((c) => !c.roles.has("developer"));
  const maxApps = Math.max(1, ...all.map((c) => c.apps.length));
  // The tiles describe the apps in view: all of them, or the chosen area or app.
  const singleDev = scoped.filter((a) => a.developers === 1).length;
  const noArch = scoped.filter((a) => !a.hasArchitect).length;
  const appsHref = (filter: string) => `/applications?filter=${filter}${fArea ? `&area=${encodeURIComponent(fArea)}` : ""}`;
  const teams = new Set(builders.map((b) => b.team).filter(Boolean)).size;
  const withPeople = scoped.filter((a) => a.people.some((p) => !p.open)).length;
  const touched = new Set(positions.flatMap((p) => p.assignments.map((x) => x.application.code))).size;

  const note = (c: Card) => {
    if (!c.roles.has("developer")) return { text: `${[...c.roles].map((r) => lower(roleLabel(v, r))).join(", ")} on ${plural(c.apps.length, "app")}`, tone: "text-mute" };
    const only = c.apps.filter((a) => a.developers === 1).length;
    if (only) return { text: `Only developer on ${only} ${only === 1 ? "app" : "apps"}`, tone: "text-critical" };
    const leadT1 = c.apps.filter((a) => a.tier === 1 && a.people.some((p) => p.personId === c.id && p.role === "developer" && p.isPrimary)).length;
    if (leadT1) return { text: `Lead on ${leadT1} of the most critical ${leadT1 === 1 ? "app" : "apps"}`, tone: "text-watch" };
    return { text: "Shared coverage on all apps", tone: "text-mute" };
  };

  const PersonCard = ({ c }: { c: Card }) => {
    const n = note(c);
    const load = c.apps.length / maxApps;
    return (
      <div className="panel p-4">
        <div className="flex items-center gap-3">
          <Avatar name={c.name} initials={c.initials} size={40} />
          <div className="min-w-0 flex-1">
            <Link href={`/people/${c.id}`} className="block truncate text-[15px] font-semibold hover:text-accent-ink">{c.name}</Link>
            <div className="truncate text-[12.5px] text-mute">{[c.title, c.team].filter(Boolean).join(" · ")}</div>
          </div>
          <div className="text-right"><div className="text-[20px] leading-none font-semibold">{c.apps.length}</div><div className="text-[11px] text-faint">apps</div></div>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line">
          {/* Spread is a risk for developers; for owners and managers it is just their portfolio. */}
          <div className={`h-full ${!c.roles.has("developer") ? "bg-neutral-bar" : load > 0.7 ? "bg-critical" : load > 0.45 ? "bg-watch" : "bg-good"}`} style={{ width: `${load * 100}%` }} />
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {c.apps.slice(0, 6).map((a) => (
            <Link key={a.code} href={appHref(a.code)} className="chip font-mono text-[11px] hover:border-faint">{a.code}</Link>
          ))}
          {c.apps.length > 6 && <span className="chip font-mono text-[11px]">+{c.apps.length - 6}</span>}
        </div>
        <div className={`mt-2.5 text-[13px] ${n.tone}`}>{n.text}</div>
      </div>
    );
  };

  return (
    <div>
      <PageHeader eyebrow="Who does what" title={v.people} sub="Who keeps each app running, and where the coverage is thin." right={<span className="flex flex-wrap items-center gap-4"><Link href={`/call${fArea ? `?area=${encodeURIComponent(fArea)}` : ""}`} className="link text-[13.5px]">Who do I call? →</Link><AdminEditLink href="/people/new" label="+ Add a person" /></span>} />
      <FilterBar
        params={sp}
        search={{ key: "q", placeholder: "Find a person or job title", value: sp.q ?? "" }}
        filters={[
          { key: "area", label: v.businessArea, options: areaOptions, value: (fArea && areaOptions.find((o) => o.value.toUpperCase() === fArea)?.value) || sp.area || "" },
          { key: "app", label: v.application, options: appOptions, value: (fApp && appOptions.find((o) => o.value.toUpperCase() === fApp)?.value) || sp.app || "" },
          { key: "role", label: "Role", options: roleOptions, value: fRole },
          ...(teamOptions.length ? [{ key: "team", label: "Team", options: teamOptions, value: fTeam }] : []),
        ]}
        shown={`${plural(all.length, "person", "people")} of ${everyone} named on an app`}
      />
      <div className="mb-5 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        <div className="panel p-4"><div className="lbl">{v.people}</div><div className="mt-2 text-[32px] leading-none font-semibold">{filtered ? all.length : shell.people}</div><div className="mt-2 text-[13px] text-mute">{teams ? `across ${plural(teams, "team")}` : `named on ${plural(withPeople, "app")}`}</div></div>
        {positions.length > 0 && <div className="panel bg-gradient-to-br from-warn-soft to-panel p-4"><div className="lbl">Open positions</div><div className="mt-2 text-[32px] leading-none font-semibold text-watch">{positions.length}</div><div className="mt-2 text-[13px] text-mute">touching {plural(touched, "app")}</div></div>}
        {/* Only meaningful once developers are recorded: before that every app would "have none". */}
        {builders.length > 0 && <Link href={appsHref("single-dev")} className="panel bg-gradient-to-br from-risk-soft to-panel p-4"><div className="lbl">Rely on one developer</div><div className="mt-2 text-[32px] leading-none font-semibold text-critical">{singleDev}</div><div className="mt-2 text-[13px] text-mute">apps with only one developer</div></Link>}
        {withPeople > 0 && <Link href={appsHref("no-architect")} className="panel p-4"><div className="lbl">No architect named</div><div className="mt-2 text-[32px] leading-none font-semibold">{noArch}</div><div className="mt-2 text-[13px] text-mute">of {plural(scoped.length, "app")}</div></Link>}
      </div>

      {all.length === 0 && filtered && <Empty>Nobody on an app matches these filters.</Empty>}
      {all.length === 0 && !filtered && <Empty>Nobody is on an app yet. Add people on an app’s People tab, or upload a sheet with owner, support and developer columns.</Empty>}
      <div className={`grid grid-cols-1 gap-5 ${positions.length ? "xl:grid-cols-[1fr_380px]" : ""}`}>
        <div className="flex flex-col gap-6">
          {builders.length > 0 && (
            <section>
              <h2 className="mb-3 text-[17px] font-semibold">Developers <span className="text-[13px] font-normal text-mute">most apps first</span></h2>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">{builders.map((c) => <PersonCard key={c.id} c={c} />)}</div>
            </section>
          )}
          {leaders.length > 0 && (
            <section>
              <h2 className="mb-3 text-[17px] font-semibold">Owners, support and architects</h2>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">{leaders.map((c) => <PersonCard key={c.id} c={c} />)}</div>
            </section>
          )}
          {([["Not on an app yet", true], ["No longer here", false]] as const).map(([title, here]) => {
            // They have no app or role, so those filters leave them out; a name or team can still find them.
            const list = offApps.filter((p) => p.isActive === here && !fArea && !fApp && !fRole && (!fTeam || p.team?.name === fTeam) && (!q || `${p.fullName}\n${p.jobTitle ?? ""}`.toLowerCase().includes(q)));
            return list.length > 0 && (
              <section key={title}>
                <h2 className="mb-3 text-[17px] font-semibold">{title} <span className="text-[13px] font-normal text-mute">{list.length}</span></h2>
                <div className="flex flex-wrap gap-2">
                  {list.map((p) => <Link key={p.id} href={`/people/${p.id}`} className="chip px-3 py-1.5 text-[13px] hover:border-faint">{p.fullName}{p.jobTitle ? <span className="text-faint">{p.jobTitle}</span> : null}</Link>)}
                </div>
              </section>
            );
          })}
          {all.length > 0 && builders.length === 0 && (
            <p className="rounded-[14px] border border-dashed border-line-2 p-4 text-[13.5px] text-mute">
              No developers recorded yet. Add them on each app’s People tab, or with a Developers column in your sheet, to see who carries the most apps and where one person is the only one who knows an app.
            </p>
          )}
        </div>
        {positions.length > 0 && <aside className="panel self-start p-5">
          <div className="mb-4 flex items-baseline">
            <h2 className="text-[17px] font-semibold">Open positions</h2>
            <span className="ml-auto font-mono text-[13px] text-watch">{positions.length}</span>
          </div>
          <div className="flex flex-col gap-2.5">
            {positions.map((p) => {
              const tiers = p.assignments.map((x) => x.application.tier).filter((t): t is number => t !== null);
              const top = tiers.length ? Math.min(...tiers) : null;
              return (
                <div key={p.id} className="rounded-[10px] border border-dashed border-warn-line p-3">
                  <div className="flex items-center">
                    <span className="text-[14.5px] font-semibold">{p.title}</span>
                    {top && <span className="chip ml-auto text-[11px]">{tierText(top)}</span>}
                  </div>
                  <div className="mt-1 text-[12.5px] text-mute">
                    {p.team?.name ?? "No team"}
                    {p.assignments.length === 0 && " · not on any app yet"}
                    {p.assignments.map((x) => (
                      <span key={x.id}>
                        {" · "}
                        <Link href={appHref(x.application.code)} className="font-mono hover:text-ink">{x.application.code}</Link>
                      </span>
                    ))}
                  </div>
                  {admin && (
                    <details className="mt-2 text-[13px]">
                      <summary className="link inline-block cursor-pointer list-none">Fill, rename or close</summary>
                      <div className="mt-3 flex flex-col gap-3">
                        <ActionForm action={fillPositionAction} submit="Filled" submitClass="btn" saved="Filled." className="flex gap-2 [&>div]:mt-0">
                          <input type="hidden" name="id" value={p.id} />
                          <select name="personId" required defaultValue="" aria-label={`Who filled ${p.title}`} className={`${INPUT} min-w-0 py-1.5 text-[13.5px]`}>
                            <option value="" disabled>Who filled it…</option>
                            {pickable.map((x) => <option key={x.id} value={x.id}>{x.fullName}</option>)}
                          </select>
                        </ActionForm>
                        <ActionForm action={renamePositionAction} submit="Rename" submitClass="btn" className="flex gap-2 [&>div]:mt-0">
                          <input type="hidden" name="id" value={p.id} />
                          <input name="title" defaultValue={p.title} maxLength={120} required aria-label="Position title" className={`${INPUT} min-w-0 py-1.5 text-[13.5px]`} />
                        </ActionForm>
                        <ConfirmButton action={closePositionAction} fields={{ id: p.id }} label="Close it, it won’t be filled" confirm={`Close the ${p.title} position? It comes off ${plural(p.assignments.length, "app")}.`} />
                      </div>
                    </details>
                  )}
                </div>
              );
            })}
          </div>
        </aside>}
      </div>
    </div>
  );
}
