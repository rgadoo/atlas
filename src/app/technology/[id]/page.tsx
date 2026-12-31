import { recordTitle } from "@/lib/title";
import { tierText } from "@/lib/contacts";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { isAdmin, requireAdmin } from "@/lib/admin";
import { safePath } from "@/lib/admin-token";
import { prisma } from "@/lib/db";
import { getPortfolio, getToday, getVocab } from "@/lib/data";
import { appHref, firstParam, fullDate, monthYear, plural } from "@/lib/format";
import { dayValue, uuid } from "@/lib/forms/common";
import { TECH_CATEGORIES, TECH_CATEGORY_LABEL } from "@/lib/forms/catalog";
import { lastSupportDay, supportStatus } from "@/lib/scoring";
import { Fresh } from "@/components/fresh";
import { ActionForm, ConfirmButton } from "@/components/form-kit";
import { Check, Field, INPUT } from "@/components/fields";
import { EditablePanel } from "@/components/in-place";
import { FormHeader } from "@/components/form-header";
import { Panel } from "@/components/ui";
import { deleteTechnologyAction, saveTechnologyAction } from "../actions";

const SOURCE = { endoflife: "endoflife.date", vendor: "the vendor", manual: "typed in here" } as const;

export const generateMetadata = recordTitle((id) => prisma.technology.findUnique({ where: { id }, select: { name: true } }).then((r) => r?.name));

/** One technology and version: how long it is supported and which apps depend on it. ?edit=1 changes it; "new" adds one. */
export default async function TechnologyDetailPage({ params, searchParams }: PageProps<"/technology/[id]">) {
  await connection();
  const { id: idParam } = await params;
  const sp = await searchParams;
  const isNew = idParam === "new";
  const id = isNew ? null : uuid(idParam);
  if (!isNew && !id) notFound();
  const editing = isNew || !!firstParam(sp.edit);
  if (editing) await requireAdmin(isNew ? "/technology/new" : `/technology/${id}?edit=1`);
  const [v, today, admin, tech] = await Promise.all([
    getVocab(),
    getToday(),
    isAdmin(),
    id ? prisma.technology.findUnique({ where: { id }, include: { usedBy: { include: { application: { select: { code: true, name: true, tier: true, archivedAt: true, businessArea: { select: { name: true, color: true } } } } } } } }) : null,
  ]);
  if (!isNew && !tech) notFound();
  const section = { href: "/technology", label: v.technology };

  const form = (
    <ActionForm action={saveTechnologyAction} submit={tech ? "Save" : "Add technology"} back={safePath(firstParam(sp.back)) ?? (tech ? `/technology/${tech.id}` : "/technology")}>
            {tech && <input type="hidden" name="id" value={tech.id} />}
            <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 gap-y-4">
              <Field label="Name" hint="one per version, e.g. .NET 8">
                <input name="name" required maxLength={120} defaultValue={tech?.name} placeholder="SQL Server 2019" autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Category">
                <select name="category" required defaultValue={tech?.category ?? ""} className={INPUT}>
                  <option value="" disabled>
                    Pick one…
                  </option>
                  {TECH_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {TECH_CATEGORY_LABEL[c]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Product" hint="blank: worked out from the name">
                <input name="family" maxLength={120} defaultValue={tech?.family} placeholder="SQL Server" autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Version" hint="blank: worked out from the name">
                <input name="version" maxLength={40} defaultValue={tech?.version ?? ""} placeholder="2019" autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Vendor">
                <input name="vendor" maxLength={120} defaultValue={tech?.vendor ?? ""} placeholder="Microsoft" autoComplete="off" className={INPUT} />
              </Field>
              <div className="flex items-end pb-2">
                <Check name="isLts" label="Long-term support release" defaultChecked={tech?.isLts} />
              </div>
              <Field label="End of support" hint="regular fixes stop">
                <input name="supportEnd" type="date" defaultValue={dayValue(tech?.supportEnd)} className={INPUT} />
              </Field>
              <Field label="End of security fixes" hint="if later than support">
                <input name="securityEnd" type="date" defaultValue={dayValue(tech?.securityEnd)} className={INPUT} />
              </Field>
              <Field label="Support note" hint="when there are no dates, e.g. “Supported while the vendor contract lasts”" className="sm:col-span-2">
                <input name="supportNote" maxLength={500} defaultValue={tech?.supportNote ?? ""} autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Other names" hint="how spreadsheets may write it, separated by commas" className="sm:col-span-2">
                <input name="aliases" maxLength={400} defaultValue={tech?.aliases.join(", ")} placeholder="MSSQL 2019, SQL 2019" autoComplete="off" className={INPUT} />
              </Field>
            </div>
          </ActionForm>
  );
  const remove = tech && !tech.usedBy.length && (
          <Panel title="Remove">
            <ConfirmButton action={deleteTechnologyAction} fields={{ id: tech.id }} label="Remove this technology" confirm={`Remove ${tech.name} from Atlas? This can't be undone.`} />
          </Panel>
        );
  if (editing)
    return (
      <div className="flex flex-col gap-5">
        <FormHeader in={section} title={tech ? `Edit ${tech.name}` : "Add technology"} sub={tech ? undefined : "One entry per version. Only the name and category are needed."} />
        <Panel>
          <Fresh>{form}</Fresh>
        </Panel>
        {remove}
      </div>
    );

  const t = tech!;
  const status = supportStatus(t, today);
  const last = lastSupportDay(t);
  const lists = [
    { title: "Runs on it today", apps: t.usedBy.filter((u) => u.status === "current" && !u.application.archivedAt) },
    { title: "Moving to it", apps: t.usedBy.filter((u) => u.status === "target" && !u.application.archivedAt) },
  ];
  // Developers on the apps that run on it: whoever wants help with it can ask them.
  const know = new Map<string, { name: string; title: string | null; apps: string[] }>();
  for (const a of (await getPortfolio()).filter((x) => x.stack.some((s) => s.id === t.id && s.status === "current")))
    for (const p of a.people.filter((x) => x.role === "developer" && !x.open && !x.left)) know.set(p.personId!, { name: p.name, title: p.jobTitle, apps: [...(know.get(p.personId!)?.apps ?? []), a.name] });
  const helpers = [...know].sort((a, b) => b[1].apps.length - a[1].apps.length || a[1].name.localeCompare(b[1].name)).slice(0, 8);
  const facts: [string, React.ReactNode][] = [
    ["Category", TECH_CATEGORY_LABEL[t.category]],
    ["Vendor", t.vendor],
    ["Regular support ends", t.supportEnd && fullDate(t.supportEnd)],
    ["Security fixes end", t.securityEnd && fullDate(t.securityEnd)],
    ["Long-term support", t.isLts ? "Yes" : null],
    ["Note", t.supportNote],
    ["Dates checked", t.datesCheckedOn && `${fullDate(t.datesCheckedOn)}, ${SOURCE[t.datesSource]}`],
    ["Also written as", t.aliases.join(", ")],
  ];
  const details = (
          <dl className="-mt-1 text-[14px]">
            {facts.map(([k, x]) => (
              <div key={k} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 border-b border-line py-2.5 last:border-0">
                <dt className="text-faint">{k}</dt>
                <dd className="break-words text-ink-2">{x || <span className="text-faint">Not known</span>}</dd>
              </div>
            ))}
          </dl>
  );
  return (
    <div className="flex flex-col gap-5">
      <FormHeader
        in={section}
        title={t.name}
        sub={
          status === "ended" ? <span className="text-critical">Outdated: no security fixes since {monthYear(last!)}</span>
          : status === "cliff" ? <span className="text-watch">Security fixes stop {monthYear(last!)}</span>
          : status === "full" || status === "security_only" ? `Kept up to date until ${monthYear(last!)}${status === "security_only" ? ", security fixes only" : ""}`
          : (t.supportNote ?? "Support dates not known yet")
        }
        right={!admin && <Link href={`/technology/${t.id}?edit=1`} className="btn">Edit this technology</Link>}
      />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <div className="flex flex-col gap-5">
          {lists.map(({ title, apps }, i) =>
            i === 1 && !apps.length ? null : (
              <Panel key={title} title={title} sub={plural(apps.length, "app")}>
                {apps.length === 0 ? (
                  <p className="text-[14px] text-mute">No app uses it.</p>
                ) : (
                  <ul className="-mt-1">
                    {apps.sort((a, b) => (a.application.tier ?? 9) - (b.application.tier ?? 9) || a.application.name.localeCompare(b.application.name)).map((u) => (
                      <li key={u.id} className="flex items-center gap-3 border-b border-line py-2.5 text-[14px] last:border-0">
                        <span className="dot" style={{ background: u.application.businessArea.color }} title={u.application.businessArea.name} />
                        <Link href={appHref(u.application.code, "/technology")} className="font-medium hover:text-accent-ink">{u.application.name}</Link>
                        {u.application.tier && <span className="chip ml-auto text-[11px]">{tierText(u.application.tier)}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            ),
          )}
        </div>
        <div className="flex flex-col gap-5">
          {helpers.length > 0 && (
            <Panel title="Who works with it" sub="Developers on the apps that run on it">
              <ul className="-mt-1">
                {helpers.map(([personId, p]) => (
                  <li key={personId} className="flex items-baseline gap-3 border-b border-line py-2.5 text-[14px] last:border-0">
                    <Link href={`/people/${personId}`} className="font-medium hover:text-accent-ink">{p.name}</Link>
                    <span className="text-[13px] text-mute">{p.title}</span>
                    <span className="ml-auto text-[13px] text-mute" title={p.apps.join(", ")}>{plural(p.apps.length, "app")}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {admin ? <EditablePanel title="Details" edit="Edit" form={form}>{details}</EditablePanel> : <Panel title="Details">{details}</Panel>}
        </div>
      </div>
      {admin && remove}
    </div>
  );
}
