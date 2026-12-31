import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdmin, requireAdmin } from "@/lib/admin";
import { getAppDetail, getCustomFields, getToday, getVocab } from "@/lib/data";
import { prisma } from "@/lib/db";
import { factKey } from "@/lib/facts/fields";
import { LIFECYCLE_LABEL, SOURCING_LABEL } from "@/lib/forms/apps";
import { dayValue } from "@/lib/forms/common";
import { DECISION_LABEL, DECISIONS, reviewStamp } from "@/lib/forms/review";
import { DocumentForm } from "@/app/documents/document-form";
import { AddHere, EditablePanel, InPlace } from "@/components/in-place";
import { EditChoice, EditStack, EditValue, getAreas } from "../_forms/editors";
import { ReviewForm } from "../_forms/review-forms";
import { ConfirmButton } from "@/components/form-kit";
import { archiveAppAction } from "../_forms/actions";
import { DetailsForm } from "../_forms/details-form";
import { FactsForm } from "../_forms/facts-form";
import { ago, appHref, firstParam, fullDate, pipelineUrl, primaryLink, shortText, webUrl, repoName } from "@/lib/format";
import { shownLinks } from "@/lib/links";
import { tierText } from "@/lib/contacts";
import { Contacts } from "../_parts/contacts";
import { appTitle } from "@/lib/title";
import { calendarDay, supportStatus } from "@/lib/scoring";
import { Panel, RepoLink } from "@/components/ui";
import { DocumentList } from "@/components/document-list";
import { showFact } from "@/lib/facts/query";
import { lower } from "@/lib/vocab";

export const generateMetadata = appTitle();

export default async function AppOverviewPage({ params, searchParams }: PageProps<"/applications/[code]">) {
  const { code } = await params;
  const [detail, today, admin, v, fields] = await Promise.all([getAppDetail(code), getToday(), isAdmin(), getVocab(), getCustomFields()]);
  if (!detail) notFound();
  const { app, links, documents, notes } = detail;
  const sp = await searchParams;
  const edit = firstParam(sp.edit);
  // Old links to the separate edit forms: turn editing on if needed, then everything is changed right here.
  if (edit) await requireAdmin(appHref(app.code));
  const href = (sub: string) => appHref(app.code, sub);

  const current = app.stack.filter((s) => s.status === "current");
  const target = app.stack.find((s) => s.status === "target");
  const repo = primaryLink(links, "repository");
  const pipeline = primaryLink(links, "pipeline");
  const scan = primaryLink(links, "security_profile");
  const shown = shownLinks(links);
  const unlink = "Leave it empty to unlink.";
  const relink = "Changing it hides the results that came from the old one, and the warnings based on them, until the new one is read. Putting the old one back brings them back.";
  const suggested = links.filter((l) => l.status === "suggested").length;
  const hosting = current.filter((s) => s.category === "hosting").map((s) => s.name);
  const review = admin ? await prisma.assessment.findFirst({ where: { applicationId: app.id }, orderBy: [{ assessedOn: "desc" }, { createdAt: "desc" }] }) : null;
  const [areas, others] = admin ? await Promise.all([getAreas(), prisma.application.findMany({ where: { archivedAt: null, NOT: { id: app.id } }, select: { id: true, name: true }, orderBy: { name: "asc" } })]) : [[], []];
  const long = shortText(app.description) !== app.description.trim();
  const reviewed = app.assessment && [fullDate(app.assessment.assessedOn), app.assessment.timeDecision && DECISION_LABEL[app.assessment.timeDecision as keyof typeof DECISION_LABEL]].filter(Boolean).join(" · ");
  const data = app.dataTags.join(", ");
  const about: [string, ReactNode][] = [
    ...(admin ? [["Code", <EditValue key="code" appId={app.id} field="code" label="Code" value={app.code} max={16} mono hint="Short and unique. It is also in this page's address, so older links to it stop working.">{app.code}</EditValue>] as [string, ReactNode]] : []),
    [v.businessArea, <EditChoice key="area" app={app} field="area">{app.area.name}</EditChoice>],
    ["Importance", <EditChoice key="tier" app={app} field="tier">{app.tier ? tierText(app.tier) : admin ? null : "Not set"}</EditChoice>],
    ...(app.catalogId || admin ? [["Catalog ID", <EditValue key="catalog" appId={app.id} field="catalog" label="Catalog ID" value={app.catalogId ?? ""} max={60} mono hint="The ID your system catalog gives it. Loading a sheet with this ID always finds this one, even after a rename.">{app.catalogId}</EditValue>] as [string, ReactNode]] : []),
    ...(app.parent || admin ? [["Part of", <EditValue key="parent" appId={app.id} field="parent" label="Part of" value={app.parent?.id ?? ""} holds choices={[{ value: "", label: "Nothing bigger" }, ...others.map((o) => ({ value: o.id, label: o.name }))]}>{app.parent && <Link href={appHref(app.parent.code)} className="link">{app.parent.name}</Link>}</EditValue>] as [string, ReactNode]] : []),
    ...(app.parts?.length ? [["Includes", <span key="parts">{app.parts.map((p, i) => <span key={p.code}>{i > 0 && ", "}<Link href={appHref(p.code)} className="link">{p.name}</Link></span>)}</span>] as [string, ReactNode]] : []),
    ["Lifecycle", <EditChoice key="lifecycle" app={app} field="lifecycle">{LIFECYCLE_LABEL[app.lifecycle as keyof typeof LIFECYCLE_LABEL]}</EditChoice>],
    ...(hosting.length || admin ? [["Hosting", <EditStack key="hosting" appId={app.id} only="hosting" label="Hosting" holds={false}>{hosting.join(", ")}</EditStack>] as [string, ReactNode]] : []),
    ["Built by", <EditChoice key="sourcing" app={app} field="sourcing">{SOURCING_LABEL[app.sourcing as keyof typeof SOURCING_LABEL]}</EditChoice>],
    ...(data || admin ? [["Data it holds", <EditValue key="data" appId={app.id} field="data" label="Data it holds" value={data} hint="Separate with commas, e.g. PII, Financial">{app.dataTags.join(" · ")}</EditValue>] as [string, ReactNode]] : []),
    ...(admin
      ? [["Last reviewed", <InPlace key="review" label="Last reviewed" form={<ReviewForm appId={app.id} was={reviewStamp(review)} today={dayValue(calendarDay(today))} decisions={DECISIONS.map((d) => ({ value: d, label: DECISION_LABEL[d] }))} now={review && { assessedOn: dayValue(review.assessedOn), knowledgeScore: String(review.knowledgeScore), timeDecision: review.timeDecision ?? "", assessedBy: review.assessedBy, summary: review.summary }} />}>{reviewed}</InPlace>] as [string, ReactNode]]
      : reviewed ? [["Last reviewed", reviewed] as [string, ReactNode]] : []),
  ];
  const groups = [...new Set(fields.map((f) => f.groupName))];
  const newField = `/admin/fields/new?back=${encodeURIComponent(appHref(app.code))}`;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <div className="min-w-0 lg:col-span-2">
        <Contacts app={app} v={v} admin={admin} back={appHref(app.code)} developers action={<Link className="link" href={href("/people")}>Whole team →</Link>} />
      </div>
      <div className="flex min-w-0 flex-col gap-5">
        <Frame title="About" on={admin} edit="Edit all" form={<><p className="mb-4 text-[13.5px] text-mute">Hosting and the last review have their own pencils, beside their values.</p><DetailsForm v={v} areas={areas} back={appHref(app.code)} app={{ ...app, areaId: areas.find((a) => a.code === app.area.code)?.id ?? "" }} /></>}>
          {long && <p className="mb-4 text-[14.5px] leading-relaxed whitespace-pre-line text-ink-2">{app.description}</p>}
          <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-y-2.5 text-[14px] sm:grid-cols-[130px_minmax(0,1fr)]">
            {about.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-faint">{k}</dt>
                <dd className="flex min-w-0 text-ink-2">{v}</dd>
              </div>
            ))}
          </dl>
        </Frame>

        {groups.map((group) => {
          const mine = fields.filter((f) => f.groupName === group);
          return (
            <Frame
              key={group}
              title={group}
              on={admin}
              edit="Fill in all"
              form={<FactsForm appId={app.id} back={appHref(app.code)} groups={[{ name: group, fields: mine.map((f) => ({ key: f.key, label: f.label, help: f.help, type: f.type, options: f.options, value: app.facts[f.key]?.value ?? "" })) }]} />}
            >
              <dl className="-mt-1 text-[14px]">
                {mine.map((f) => {
                  const fact = app.facts[f.key];
                  const web = f.type === "link" && !!fact && /^https?:\/\//.test(fact.value);
                  return (
                    <div key={f.id} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 border-b border-line py-2.5 last:border-0">
                      <dt className="text-faint" title={f.help || undefined}>{f.label}</dt>
                      <dd className="min-w-0">
                        <EditValue appId={app.id} field={factKey(f.key)} label={f.label} value={fact?.value ?? ""} hint={f.help} holds={web} fact={{ id: f.id, type: f.type, options: f.options, back: appHref(app.code) }}>
                          {fact && (web ? (
                            <a href={fact.value} target="_blank" rel="noopener noreferrer" className="link break-all">{fact.value}</a>
                          ) : (
                            <span className="break-words whitespace-pre-line text-ink-2">{showFact({ kind: f.type === "date" ? "date" : "text" }, fact.value)}</span>
                          ))}
                        </EditValue>
                        {fact && <span className="block text-[12.5px] text-faint">{fact.source}, {fullDate(fact.asOf)}</span>}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </Frame>
          );
        })}
        {admin && (
          <p className="px-1 text-[13.5px] text-mute">
            Something here you can&apos;t find a place for? <Link className="link" href={newField}>Add a new fact to keep</Link> for every {lower(v.application)}. {fields.length > 0 && <>Have the same fact for many? <Link className="link" href="/data/type">Fill it in for all of them in one list</Link>.</>}
          </p>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-5">
        <DocumentList docs={documents} notes={notes} code={app.code} max={5} moreHref={`${href("/pulse")}#history`} add={admin && <AddHere label="+ Write a document" title={`A document about ${app.name}`} form={<DocumentForm apps={[]} only={app.id} today={dayValue(calendarDay(today))} back="" />} />} />

        <Panel title="What it runs on" action={<Link className="link" href={href("/technology")}>Details →</Link>}>
          <EditStack appId={app.id} label="What it runs on">
          {current.length > 0 && (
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
              {target && <span className="w-full text-[13px] text-mute">Moving to <span className="text-accent-ink">{target.name}</span></span>}
            </div>
          )}
          </EditStack>
        </Panel>

        <Panel title="Code & tools">
          <dl className="-mt-1 text-[14px]">
            <LinkRow label="Repository">
              <EditValue appId={app.id} field="repository" label="Repository" value={shown.repository} holds={!!repo} max={200} mono placeholder="org/repo or a github.com link" hint={shown.repository ? `${unlink} ${relink}` : unlink}>
                {repo && (
                  <div className="min-w-0">
                    <div><RepoLink name={repoName(repo.externalRef, repo.dataSource.settings)} /></div>
                    <div className="mt-0.5 w-full text-[12.5px] text-faint">
                      {app.activity.lastCommitAt ? `last commit ${ago(app.activity.lastCommitAt, today)}` : "activity appears after the next GitHub sync"}
                    </div>
                  </div>
                )}
              </EditValue>
            </LinkRow>
            <LinkRow label="Build pipeline">
              <EditValue appId={app.id} field="pipeline" label="Build pipeline" value={shown.pipeline} max={200} mono placeholder="folder/job-name" hint={shown.pipeline ? `${unlink} ${relink}` : unlink}>
                {pipeline && <ToolLink name={pipeline.externalRef} href={pipelineUrl(pipeline.externalRef, pipeline.dataSource.baseUrl)} />}
              </EditValue>
            </LinkRow>
            <LinkRow label="Security scan">
              <EditValue appId={app.id} field="security" label="Security scan" value={shown.security} max={200} mono placeholder="Profile name" hint={shown.security ? `${unlink} ${relink}` : unlink}>
                {scan && <ToolLink name={scan.externalRef} href={webUrl(scan.externalRef)} />}
              </EditValue>
            </LinkRow>
          </dl>
          {suggested > 0 && (
            <Link href="/data/links" className="mt-1 block text-[13px] text-watch hover:text-ink">
              {suggested === 1 ? "1 suggested link" : `${suggested} suggested links`} waiting for review →
            </Link>
          )}
          {!repo && !pipeline && !scan && <p className="mt-1 text-[12.5px] text-faint">Linking these fills the health page: commits, builds and scan results.</p>}
        </Panel>

        {admin && (
          <details className="panel p-5">
            <summary className="cursor-pointer text-[14px] text-mute hover:text-ink">Archive this {lower(v.application)}</summary>
            <p className="my-3 text-[14px] text-mute">For something no longer in use. It leaves every list, page and score but keeps its history, and you can bring it back from the bottom of the {v.applications} page.</p>
            <ConfirmButton action={archiveAppAction} fields={{ id: app.id }} label="Archive" confirm={`Archive ${app.name}? You can bring it back later.`} />
          </details>
        )}
      </div>
    </div>
  );
}

/** A panel that also offers its whole form while editing is on. */
function Frame({ on, title, edit, form, children }: { on: boolean; title: string; edit: string; form: ReactNode; children: ReactNode }) {
  return on ? <EditablePanel title={title} edit={edit} form={form}>{children}</EditablePanel> : <Panel title={title}>{children}</Panel>;
}

/** A name in another tool: a link when Atlas knows its address, and says so when it doesn't. */
function ToolLink({ name, href }: { name: string; href: string | null }) {
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="link font-mono text-[13px] break-all">{name} ↗</a>
  ) : (
    <span className="min-w-0"><span className="font-mono text-[13px] break-all text-ink-2">{name}</span><span className="block text-[13px] text-faint">No web address recorded</span></span>
  );
}

function LinkRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-4 border-b border-line py-2.5 last:border-0">
      <dt className="text-faint">{label}</dt>
      <dd className="flex min-w-0">{children}</dd>
    </div>
  );
}

