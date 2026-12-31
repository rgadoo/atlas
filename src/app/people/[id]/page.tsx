import { recordTitle } from "@/lib/title";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { isAdmin, requireAdmin } from "@/lib/admin";
import { safePath } from "@/lib/admin-token";
import { prisma } from "@/lib/db";
import { getPortfolio, getVocab } from "@/lib/data";
import { appHref, firstParam, plural } from "@/lib/format";
import { initials } from "@/lib/portfolio";
import { uuid } from "@/lib/forms/common";
import { roleLabel } from "@/lib/vocab";
import { isContactRole, pair, telHref, tierText } from "@/lib/contacts";
import { Fresh } from "@/components/fresh";
import { ActionForm, ConfirmButton } from "@/components/form-kit";
import { Check, Field, INPUT } from "@/components/fields";
import { FormHeader } from "@/components/form-header";
import { EditablePanel } from "@/components/in-place";
import { Avatar, Panel } from "@/components/ui";
import { deletePersonAction, savePersonAction } from "../actions";

export const generateMetadata = recordTitle((id) => prisma.person.findUnique({ where: { id }, select: { fullName: true } }).then((r) => r?.fullName));

/** One person: who they are and every app they are on. ?edit=1 changes them in place; "new" adds one. */
export default async function PersonPage({ params, searchParams }: PageProps<"/people/[id]">) {
  await connection();
  const { id: idParam } = await params;
  const sp = await searchParams;
  const isNew = idParam === "new";
  const id = isNew ? null : uuid(idParam);
  if (!isNew && !id) notFound();
  const editing = isNew || !!firstParam(sp.edit);
  if (editing) await requireAdmin(isNew ? "/people/new" : `/people/${id}?edit=1`);

  const [v, teams, person, admin] = await Promise.all([
    getVocab(),
    editing || (await isAdmin()) ? prisma.team.findMany({ select: { name: true }, orderBy: { name: "asc" } }) : [],
    id
      ? prisma.person.findUnique({
          where: { id },
          include: { team: true, assignments: { include: { application: { select: { code: true, name: true, tier: true, archivedAt: true, businessArea: { select: { name: true, color: true } } } } } } },
        })
      : null,
    isAdmin(),
  ]);
  if (!isNew && !person) notFound();
  const section = { href: "/people", label: v.people };

  const form = (
    <ActionForm action={savePersonAction} submit={person ? "Save" : "Add person"} back={safePath(firstParam(sp.back)) ?? (person ? `/people/${person.id}` : "/people")}>
            {person && <input type="hidden" name="id" value={person.id} />}
            <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <Field label="Name">
                <input name="fullName" required maxLength={120} defaultValue={person?.fullName} autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Job title">
                <input name="jobTitle" maxLength={120} defaultValue={person?.jobTitle ?? ""} autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Email" hint="optional">
                <input name="email" type="email" maxLength={200} defaultValue={person?.email ?? ""} autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Phone" hint="optional">
                <input name="phone" type="tel" maxLength={40} defaultValue={person?.phone ?? ""} autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Team" hint="pick or type a new one">
                <input name="team" list="teams" maxLength={120} defaultValue={person?.team?.name ?? ""} autoComplete="off" className={INPUT} />
                <datalist id="teams">
                  {teams.map((t) => (
                    <option key={t.name} value={t.name} />
                  ))}
                </datalist>
              </Field>
              <Field label="Other names" hint="nicknames or spellings a spreadsheet may use, separated by commas" className="sm:col-span-2">
                <input name="aliases" maxLength={400} defaultValue={person?.aliases.join(", ")} autoComplete="off" className={INPUT} />
              </Field>
              {person && (
                <div className="sm:col-span-2">
                  <Check name="inactive" label="No longer here" hint="Left or moved on. They stay in past history and stop appearing as a choice for new roles." defaultChecked={!person.isActive} />
                </div>
              )}
            </div>
          </ActionForm>
  );
  const remove = person && !person.assignments.length && (
          <Panel title="Remove">
            <p className="mb-3 text-[14px] text-mute">Only for someone added by mistake. For someone who left, tick “No longer here” instead.</p>
            <ConfirmButton action={deletePersonAction} fields={{ id: person.id }} label="Remove this person" confirm={`Remove ${person.fullName} from Atlas? This can't be undone.`} />
          </Panel>
        );
  if (editing)
    return (
      <div className="flex flex-col gap-5">
        <FormHeader in={section} title={person ? `Edit ${person.fullName}` : "Add a person"} sub={person ? undefined : "You can also add someone straight from an app’s People tab."} />
        <Panel>
          <Fresh>{form}</Fresh>
        </Panel>
        {remove}
      </div>
    );

  const p = person!;
  const portfolio = await getPortfolio();
  const apps = new Map<string, { app: (typeof p.assignments)[number]["application"]; roles: string[]; backup: boolean }>();
  for (const a of p.assignments) {
    const at = apps.get(a.application.code) ?? { app: a.application, roles: [], backup: true };
    const { main, backups } = pair(portfolio.find((x) => x.code === a.application.code)?.people ?? [], a.role);
    const label = roleLabel(v, a.role);
    const standsIn = isContactRole(a.role) && !!main && main.personId !== p.id;
    at.backup &&= standsIn;
    at.roles.push(
      !isContactRole(a.role) || !main ? `${label}${a.isPrimary && a.role === "developer" ? ", lead" : ""}`
      : main.personId === p.id ? `${label}. ${backups.length ? `Backup: ${backups.map((b) => b.name).join(", ")}` : "No backup named"}`
      : `${label}, backup for ${main.name}`,
    );
    apps.set(a.application.code, at);
  }
  const alone = new Set(portfolio.filter((a) => a.developers === 1 && a.people.some((x) => x.role === "developer" && x.personId === p.id)).map((a) => a.code));
  const list = [...apps.values()].sort((a, b) => Number(!!a.app.archivedAt) - Number(!!b.app.archivedAt) || (a.app.tier ?? 9) - (b.app.tier ?? 9) || a.app.name.localeCompare(b.app.name));
  return (
    <div className="flex flex-col gap-5">
      <FormHeader
        in={section}
        title={
          <span className="flex items-center gap-3">
            <Avatar name={p.fullName} initials={initials(p.fullName)} size={44} />
            {p.fullName}
          </span>
        }
        sub={[p.jobTitle, p.team?.name, p.isActive ? null : "No longer here"].filter(Boolean).join(" · ") || undefined}
        right={
          !admin && <Link href={`/people/${p.id}?edit=1`} className="btn">Edit this person</Link>
        }
      />
      {(p.email || p.phone || p.aliases.length > 0) && (
        <p className="-mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[14px] text-mute">
          {p.phone && <a className="link" href={telHref(p.phone)}>{p.phone}</a>}
          {p.email && <a className="link" href={`mailto:${p.email}`}>{p.email}</a>}
          {p.aliases.length > 0 && <span>Also written as {p.aliases.join(", ")}</span>}
        </p>
      )}
      {admin && (
        <EditablePanel title="Details" edit="Edit" form={form}>
          <p className="text-[14px] text-mute">Name, job title, team, email, phone, other spellings, and whether they are still here.</p>
        </EditablePanel>
      )}
      {list.length === 0 && <Panel title="Looks after"><p className="text-[14px] text-mute">Not on any app yet. Open an app’s People tab to add them.</p></Panel>}
      {([["Looks after", false], ["Backup for", true]] as const).map(([title, backup]) => {
        const mine = list.filter((x) => x.backup === backup);
        if (!mine.length) return null;
        return (
          <Panel key={title} title={title} sub={`${plural(mine.filter((x) => !x.app.archivedAt).length, "app")}${!backup && alone.size ? `, the only developer on ${alone.size}` : backup ? ", when the main person is away" : ""}`}>
            <ul className="-mt-1">
            {mine.map(({ app, roles }) => (
              <li key={app.code} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2.5 text-[14px] last:border-0">
                <span className="dot" style={{ background: app.businessArea.color }} title={app.businessArea.name} />
                {app.archivedAt ? <span className="text-mute">{app.name}</span> : <Link href={appHref(app.code)} className="font-medium hover:text-accent-ink">{app.name}</Link>}
                {app.tier && <span className="chip text-[11px]">{tierText(app.tier)}</span>}
                {app.archivedAt && <span className="chip text-[11px]">Archived</span>}
                {alone.has(app.code) && <span className="chip chip-warn text-[12px]">Only developer</span>}
                <span className="ml-auto text-right text-[13.5px] text-mute">{roles.map((r) => <span key={r} className="block">{r}</span>)}</span>
              </li>
            ))}
            </ul>
          </Panel>
        );
      })}
      {admin && remove}
    </div>
  );
}
