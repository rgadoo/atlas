import { Fresh } from "@/components/fresh";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdmin, requireAdmin } from "@/lib/admin";
import { getAppDetail, getCustomFields, getToday, getVocab } from "@/lib/data";
import { prisma } from "@/lib/db";
import type { AppSummary } from "@/lib/portfolio";
import type { CustomFieldInfo } from "@/lib/facts/fields";
import { ConfirmButton } from "@/components/form-kit";
import { archiveAppAction } from "../_forms/actions";
import { DetailsForm } from "../_forms/details-form";
import { FactsForm } from "../_forms/facts-form";
import { ago, appHref, firstParam, fullDate, monthYear, primaryLink, repoName } from "@/lib/format";
import { shownLinks } from "@/lib/links";
import { FACTOR_LABEL, lastSupportDay, supportStatus, type Factors } from "@/lib/scoring";
import { Avatar, Panel, RepoLink } from "@/components/ui";
import { DocumentList } from "@/components/document-list";
import { showFact } from "@/lib/facts/query";
import { LinksForm } from "./links-form";
import { lower, roleLabel, type Vocab } from "@/lib/vocab";

const FACTOR_COLOR = (v: number) => (v >= 70 ? "bg-good" : v >= 50 ? "bg-watch" : "bg-critical");
const KEY_ROLES = ["business_owner", "dev_manager", "principal_architect"];

export default async function AppOverviewPage({ params, searchParams }: PageProps<"/applications/[code]">) {
  const { code } = await params;
  const [detail, today, admin, v, fields] = await Promise.all([getAppDetail(code), getToday(), isAdmin(), getVocab(), getCustomFields()]);
  if (!detail) notFound();
  const { app, links, documents } = detail;
  const sp = await searchParams;
  const edit = firstParam(sp.edit);
  if (edit === "details" || edit === "facts") {
    await requireAdmin(`${appHref(app.code)}?edit=${edit}`);
    return edit === "details" ? <EditDetails app={app} v={v} /> : <EditFacts app={app} fields={fields} heading={firstParam(sp.heading)} />;
  }
  const href = (sub: string) => appHref(app.code, sub);

  const current = app.stack.filter((s) => s.status === "current");
  const target = app.stack.find((s) => s.status === "target");

  // What to act on: real risks first, then the gaps worth filling. Each says where to go next.
  const attention: { text: string; tone: "risk" | "warn" | "info"; href: string; cta: string }[] = [];
  for (const s of current) {
    const st = supportStatus(s, today);
    const last = lastSupportDay(s);
    if (st === "ended" && last) attention.push({ text: `${s.name} has been out of support since ${monthYear(last)}`, tone: "risk", href: href("/technology"), cta: target ? `Upgrade to ${target.name}` : "Details" });
    else if (st === "cliff" && last) attention.push({ text: `${s.name} loses support in ${monthYear(last)}`, tone: "warn", href: href("/technology"), cta: "Details" });
  }
  if (app.openPositions) attention.push({ text: app.openPositions === 1 ? "1 open position" : `${app.openPositions} open positions`, tone: "warn", href: href("/people"), cta: v.people });
  if (app.developers === 1) attention.push({ text: "Only one developer knows this app", tone: "warn", href: href("/people"), cta: v.people });
  if (app.people.length && !app.hasArchitect) attention.push({ text: "No principal architect named", tone: "info", href: href("/people"), cta: v.people });
  if (!current.length) attention.push({ text: "No technology recorded", tone: "info", href: admin ? `${href("/technology")}?edit=1` : href("/technology"), cta: admin ? "Add it" : v.technology });

  const keyPeople = KEY_ROLES.flatMap((r) => app.people.filter((p) => p.role === r && !p.open).map((p) => ({ ...p, label: roleLabel(v, r) })));
  const lead = app.people.find((p) => p.role === "developer" && p.isPrimary && !p.open);
  if (lead) keyPeople.push({ ...lead, label: `Lead ${lower(roleLabel(v, "developer"))}` });

  const repo = primaryLink(links, "repository");
  const pipeline = primaryLink(links, "pipeline");
  const scan = primaryLink(links, "security_profile");
  const shown = shownLinks(links);
  const suggested = links.filter((l) => l.status === "suggested").length;
  const factors = (Object.entries(app.rating.factors) as [keyof Factors, number | null][]).filter(([, v]) => v !== null);
  const hosting = current.filter((s) => s.category === "hosting").map((s) => s.name);
  const about: [string, string][] = [
    [v.businessArea, app.area.name],
    ["Tier", app.tier ? `${app.tier}${app.tier === 1 ? " · critical" : ""}` : "Not set"],
    ["Lifecycle", app.lifecycle[0]!.toUpperCase() + app.lifecycle.slice(1)],
    ...(hosting.length ? [["Hosting", hosting.join(", ")] as [string, string]] : []),
    ["Built by", app.sourcing === "in_house" ? "In-house" : app.sourcing === "vendor" ? "Vendor" : "SaaS"],
    ...(app.dataTags.length ? [["Data", app.dataTags.join(" · ")] as [string, string]] : []),
    ...(app.assessment ? [["Last assessed", fullDate(app.assessment.assessedOn)] as [string, string]] : []),
  ];

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-5">
        <Panel title="Needs attention">
          {attention.length === 0 ? (
            <p className="text-[14px] text-mute">Nothing needs attention right now.</p>
          ) : (
            <ul className="-mt-1">
              {attention.slice(0, 5).map((a) => (
                <li key={a.text} className="flex items-center gap-3 border-b border-line py-2.5 text-[14px] last:border-0">
                  <span className={`dot ${a.tone === "risk" ? "bg-critical" : a.tone === "warn" ? "bg-watch" : "bg-na"}`} />
                  <span className="flex-1">{a.text}</span>
                  <Link href={a.href} className="link text-[13px] whitespace-nowrap">{a.cta} →</Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="About" action={admin && <Link className="link" href="?edit=details">Edit</Link>}>
          {app.description ? <p className="mb-4 text-[14.5px] leading-relaxed text-ink-2">{app.description}</p> : <p className="mb-4 text-[13.5px] text-faint">No description yet.</p>}
          <dl className="grid grid-cols-[110px_1fr] sm:grid-cols-[130px_1fr] gap-y-2.5 text-[14px]">
            {about.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-faint">{k}</dt>
                <dd className="text-ink-2">{v}</dd>
              </div>
            ))}
          </dl>
        </Panel>

        {[...new Set(fields.map((f) => f.groupName))].map((group) => (
          <Panel key={group} title={group} action={admin && <Link className="link" href={`?edit=facts&heading=${encodeURIComponent(group)}`}>Edit</Link>}>
            <dl className="-mt-1 text-[14px]">
              {fields
                .filter((f) => f.groupName === group)
                .map((f) => {
                  const fact = app.facts[f.key];
                  return (
                    <div key={f.id} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 border-b border-line py-2.5 last:border-0">
                      <dt className="text-faint" title={f.help || undefined}>{f.label}</dt>
                      <dd className="min-w-0">
                        {!fact ? (
                          <span className="text-faint">Not known</span>
                        ) : (
                          <>
                            {f.type === "link" && /^https?:\/\//.test(fact.value) ? (
                              <a href={fact.value} target="_blank" rel="noopener noreferrer" className="link break-all">{fact.value}</a>
                            ) : (
                              <span className="break-words whitespace-pre-line text-ink-2">{showFact({ kind: f.type === "date" ? "date" : "text" }, fact.value)}</span>
                            )}
                            <span className="block text-[12.5px] text-faint">{fact.source}, {fullDate(fact.asOf)}</span>
                          </>
                        )}
                      </dd>
                    </div>
                  );
                })}
            </dl>
          </Panel>
        ))}

        {app.rating.score !== null && (
          <Panel title="Health score" action={<Link className="link" href={href("/pulse")}>All signals →</Link>}>
            {factors.map(([k, v]) => (
              <div key={k} className="flex items-center gap-3 py-1 text-[13.5px]">
                <span className="w-28 text-ink-2">{FACTOR_LABEL[k]}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                  <div className={`h-full ${FACTOR_COLOR(v!)}`} style={{ width: `${v}%` }} />
                </div>
                <span className="w-7 text-right font-mono text-[12.5px]">{Math.round(v!)}</span>
              </div>
            ))}
            <p className="mt-2 text-[12.5px] text-faint">The score is the average of the factors that have data.</p>
          </Panel>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-5">
        <Panel title="Key people" action={<Link className="link" href={href("/people")}>All people →</Link>}>
          {keyPeople.length === 0 ? (
            <p className="text-[13.5px] text-faint">Nobody recorded yet.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {keyPeople.map((p) => (
                <li key={`${p.key}-${p.label}`} className="flex items-center gap-3">
                  <Avatar name={p.name} initials={p.initials} size={30} />
                  <div>
                    <div className="text-[14px]">{p.name}</div>
                    <div className="text-[12.5px] text-faint">{p.label}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <DocumentList docs={documents} code={app.code} max={5} moreHref={href("/notes")} />

        <Panel title="Stack" action={<Link className="link" href={href("/technology")}>Details →</Link>}>
          {current.length === 0 ? (
            <p className="text-[13.5px] text-faint">No technology recorded yet.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {current.map((s) => {
                const st = supportStatus(s, today);
                // Amber means "stops being patched within a year"; security-only support for longer is still patched.
                const cls = st === "ended" ? "chip chip-risk" : st === "cliff" ? "chip chip-warn" : st === "full" ? "chip chip-ok" : st === "security_only" ? "chip" : "chip border-dashed text-mute";
                return (
                  <span key={s.id} className={cls} title={st === "note" ? (s.supportNote ?? "") : st === "security_only" ? "Security fixes only" : undefined}>
                    {s.name}
                  </span>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel title="Code & tools">
          <dl className="-mt-1 text-[14px]">
            <div className="flex items-start justify-between gap-4 border-b border-line py-2.5">
              <dt className="text-faint">Repository</dt>
              <dd className="text-right">
                {repo ? (
                  <>
                    <RepoLink name={repoName(repo.externalRef, repo.dataSource.settings)} />
                    <div className="mt-0.5 text-[12.5px] text-faint">
                      {app.activity.lastCommitAt ? `last commit ${ago(app.activity.lastCommitAt, today)}` : "activity appears after the next GitHub sync"}
                    </div>
                  </>
                ) : (
                  <span className="text-faint">Not linked</span>
                )}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4 border-b border-line py-2.5">
              <dt className="text-faint">Build pipeline</dt>
              <dd className="font-mono text-[13px] text-ink-2">{pipeline?.externalRef ?? <span className="font-sans text-faint">Not linked</span>}</dd>
            </div>
            <div className="flex items-start justify-between gap-4 py-2.5">
              <dt className="text-faint">Security scan</dt>
              <dd className="font-mono text-[13px] text-ink-2">{scan?.externalRef ?? <span className="font-sans text-faint">Not linked</span>}</dd>
            </div>
          </dl>
          {suggested > 0 && (
            <Link href="/data/links" className="mt-1 block text-[13px] text-watch hover:text-ink">
              {suggested === 1 ? "1 suggested link" : `${suggested} suggested links`} waiting for review →
            </Link>
          )}
          {!repo && !pipeline && !scan && <p className="mt-1 text-[12.5px] text-faint">Linking these turns on the Health tab: commits, builds and scan results.</p>}
          {admin ? (
            <LinksForm key={`${shown.repository}|${shown.pipeline}|${shown.security}`} appId={app.id} values={shown} />
          ) : (
            <Link href={`/admin?next=${encodeURIComponent(href(""))}`} className="mt-3 block text-[13px] text-faint hover:text-ink">
              Turn on editing to change these
            </Link>
          )}
        </Panel>
      </div>
    </div>
  );
}

async function EditDetails({ app, v }: { app: AppSummary; v: Vocab }) {
  const areas = await prisma.businessArea.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } });
  return (
    <div className="flex max-w-[880px] flex-col gap-5">
      <Panel title="Edit details">
        <Fresh><DetailsForm v={v} areas={areas} back={appHref(app.code)} app={{ ...app, areaId: areas.find((a) => a.name === app.area.name)?.id ?? "" }} /></Fresh>
      </Panel>
      <Panel title={`Archive this ${lower(v.application)}`}>
        <p className="mb-3 text-[14px] text-mute">For something no longer in use. It leaves every list, page and score but keeps its history, and you can bring it back from the bottom of the {v.applications} page.</p>
        <ConfirmButton action={archiveAppAction} fields={{ id: app.id }} label="Archive" confirm={`Archive ${app.name}? You can bring it back later.`} />
      </Panel>
    </div>
  );
}

/** The added facts, one heading at a time when opened from that panel. */
function EditFacts({ app, fields, heading }: { app: AppSummary; fields: CustomFieldInfo[]; heading?: string }) {
  const all = [...new Set(fields.map((f) => f.groupName))];
  const groups = (heading && all.includes(heading) ? [heading] : all).map((name) => ({
    name,
    fields: fields.filter((f) => f.groupName === name).map((f) => ({ key: f.key, label: f.label, help: f.help, type: f.type, options: f.options, value: app.facts[f.key]?.value ?? "" })),
  }));
  return (
    <div className="max-w-[880px]">
      <Panel title={groups.length === 1 ? `Edit ${groups[0]!.name}` : "Edit facts"} action={<Link className="link" href="/admin/fields">Add another fact</Link>}>
        {groups.length ? <Fresh><FactsForm appId={app.id} groups={groups} back={appHref(app.code)} /></Fresh> : <p className="text-[14px] text-mute">No added facts yet.</p>}
      </Panel>
    </div>
  );
}
