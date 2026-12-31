import { pageTitle } from "@/lib/title";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getToday, getVocab } from "@/lib/data";
import { ago, appHref, firstParam, fullDate, plural } from "@/lib/format";
import { planForRun, type RunNote } from "@/lib/import/apply";
import { calendarDay } from "@/lib/scoring";
import { FIELDS } from "@/lib/import/fields";
import { factKey } from "@/lib/facts/fields";
import { EMPTY, toQuery } from "@/lib/facts/query";
import { addedChoice, NEW_FIELD, readColumnMap, readDecisions, type Plan, type RowPlan } from "@/lib/import/plan";
import { FIELD_TYPES, TYPE_LABEL } from "@/lib/facts/values";
import { lower } from "@/lib/vocab";
import { FormHeader } from "@/components/form-header";
import { Panel, Stat } from "@/components/ui";
import { ConfirmButton } from "@/components/form-kit";
import { isPeopleRun } from "@/lib/import/people";
import { PeopleRun } from "./people-run";
import type { Undone } from "@/lib/import/undo";
import { applyImport, discardImport, saveColumns, saveDecisions, undoImport } from "../actions";
import { ApplyButton } from "./apply-button";

const CATEGORY_LABEL: Record<string, string> = {
  runtime: "Runtime",
  framework: "Framework",
  data_access: "Data access",
  database: "Database",
  os: "Operating system",
  hosting: "Hosting",
  language: "Language",
  tool: "Tool",
};
const GROUPS = [...new Set(FIELDS.map((f) => f.group))];
const ROW_CHIP: Record<RowPlan["status"], [string, string]> = {
  new: ["chip chip-accent", "New"],
  update: ["chip chip-ok", "Update"],
  same: ["chip", "No change"],
  skipped: ["chip chip-risk", "Skipped"],
};
const SHOW = [
  { key: "changes", label: "Changes & issues", test: (r: RowPlan) => r.status !== "same" || r.issues.length > 0 || r.alike.length > 0 || r.blanks.length > 0 || r.kept.length > 0 },
  { key: "issues", label: "Needs a look", test: (r: RowPlan) => r.issues.length > 0 || r.alike.length > 0 },
  { key: "all", label: "Every row", test: () => true },
] as const;

export const generateMetadata = pageTitle("Check an import");

export default async function ImportRunPage({ params, searchParams }: PageProps<"/import/[id]">) {
  await connection();
  const { id } = await params;
  await requireAdmin(`/import/${encodeURIComponent(id)}`);
  const sp = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const run = await prisma.changeSet.findUnique({ where: { id }, include: { feed: { select: { name: true } } } });
  if (!run || run.source !== "import") notFound();
  if (isPeopleRun(run.columnMap)) return <PeopleRun run={run} />;
  const [today, v] = await Promise.all([getToday(), getVocab()]);

  if (run.status !== "draft") {
    const undone = ((run.counts ?? {}) as { undone?: Undone }).undone;
    const events = run.status === "applied" ? await prisma.activity.findMany({ where: { detail: { path: ["runId"], equals: run.id }, applicationId: { not: null } }, include: { application: true }, orderBy: { occurredAt: "asc" } }) : [];
    const keys = readColumnMap(run.columnMap).added.filter((k): k is string => !!k);
    const filled = run.status === "applied" && keys.length ? await prisma.customField.findMany({ where: { key: { in: keys }, archivedAt: null }, orderBy: { sortOrder: "asc" }, select: { key: true, label: true } }) : [];
    const c = (run.counts ?? {}) as Partial<Plan["counts"]> & { added?: number; updated?: number; notes?: RunNote[] };
    return (
      <div>
        <FormHeader in={{ href: "/data", label: "Add data" }} title={run.fileName} sub={run.status === "applied" ? `Applied ${fullDate(calendarDay(run.appliedAt!))} · ${ago(run.appliedAt!, today)}` : run.status === "undone" ? "Undone: what this file changed was put back." : "Discarded: nothing from this file was saved."} right={
          <span className="flex flex-wrap items-start gap-3">
            {run.status === "applied" && run.undo && <ConfirmButton action={undoImport} fields={{ id: run.id }} label="Undo this import" confirm="Undo this import? Everything it added or changed goes back to how it was. Anything edited since stays as it is." />}
          </span>
        } />
        {run.status === "undone" && undone && (
          <Panel title="What was undone">
            <p className="text-[14px] text-ink-2">{plural(undone.restored, "app")} put back, {plural(undone.removed, "added app")} removed.</p>
            {undone.kept.length > 0 && (
              <>
                <p className="mt-3 mb-1 text-[14px]">Left as they are, because they were changed again after this file. Undoing that later change takes them back to before this file too:</p>
                <ul className="list-disc pl-5 text-[14px] text-ink-2">{undone.kept.map((k) => <li key={k}>{k}</li>)}</ul>
              </>
            )}
          </Panel>
        )}
        {run.status === "applied" && (
          <>
            <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Apps added" value={c.added ?? 0} />
              <Stat label="Apps updated" value={c.updated ?? 0} />
              <Stat label="New people" value={c.newPeople ?? 0} />
              <Stat label="Rows that needed a look" value={c.issues ?? 0} tone={c.issues ? "warn" : undefined} />
            </div>
            {filled.length > 0 && (
              <p className="mb-5 rounded-[10px] border border-ok-line bg-ok-bg px-4 py-3 text-[14px] text-ok-ink">
                This file filled {filled.map((f) => f.label).join(", ")}.{" "}
                <Link className="font-medium underline" href={`/find?${toQuery({ ...EMPTY, columns: ["area", ...filled.map((f) => factKey(f.key))] })}`}>See and filter them in Find and report</Link>
              </p>
            )}
            {(c.notes?.length ?? 0) > 0 && (
              <Panel title="Worth checking" sub={plural(c.notes!.length, "row")} className="mb-5">
                <ul className="max-h-[360px] divide-y divide-line overflow-y-auto">
                  {c.notes!.map((n) => (
                    <li key={n.row} className="flex gap-3 py-2.5 text-[13.5px]">
                      <span className="w-[130px] flex-none sm:w-[260px]"><span className="font-medium">{n.name || "No name"}</span> <span className="text-faint">row {n.row}</span></span>
                      <span className="min-w-0 text-mute">{n.says.map((t) => <span key={t} className="block">{t}</span>)}</span>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
            <Panel title="What changed" sub={plural(events.length, "app")}>
              {events.length === 0 ? (
                <p className="text-[13.5px] text-mute">Nothing in this file differed from Atlas.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {events.map((e) => (
                    <li key={e.id} className="flex gap-3 py-2.5 text-[13.5px]">
                      {e.application && !e.application.archivedAt ? (
                        <Link href={appHref(e.application.code)} className="w-[130px] flex-none truncate sm:w-[260px] font-medium hover:text-accent-ink">{e.application.name}</Link>
                      ) : (
                        <span className="w-[130px] flex-none truncate sm:w-[260px] font-medium">{e.application?.name}</span>
                      )}
                      <span className="text-mute">{((e.detail as { changes?: string[] } | null)?.changes ?? []).join(" · ") || "Added"}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </>
        )}
      </div>
    );
  }

  const { sheets, map, sheet, plan } = await planForRun(prisma, run);
  const techs = await prisma.technology.findMany({ orderBy: [{ category: "asc" }, { name: "asc" }], select: { id: true, name: true, category: true } });
  const added = await prisma.customField.findMany({ where: { archivedAt: null }, orderBy: [{ sortOrder: "asc" }, { label: "asc" }], select: { key: true, label: true } });
  const choice = (i: number) => map.columns[i] ?? (map.added[i] ? addedChoice(map.added[i]!) : "");
  const rows = sheet?.rows ?? [];
  const headers = rows[map.headerRow] ?? [];
  const error = firstParam(sp.error);
  const showKey = SHOW.find((s) => s.key === firstParam(sp.show))?.key ?? "changes";
  const shown = plan.rows.filter(SHOW.find((s) => s.key === showKey)!.test);
  const given = readDecisions(run.decisions);
  const removing = given.removals === "remove";
  const keeping = given.overwrite === "keep";
  const replaces = plan.rows.reduce((n, r) => n + r.replaces, 0);
  // What the copy before this one listed and this one doesn't.
  const last = run.feedId ? await prisma.changeSet.findFirst({ where: { source: "import", status: "applied", feedId: run.feedId }, orderBy: { appliedAt: "desc" }, select: { rows: true, columnMap: true, decisions: true, appliedAt: true } }) : null;
  const here = new Set(plan.rows.flatMap((r) => (r.write?.appId ? [r.write.appId] : [])));
  const gone = last && !plan.mappingIssues.length ? (await planForRun(prisma, last)).plan.rows.filter((r) => r.write?.appId && !here.has(r.write.appId) && r.status !== "skipped") : [];
  const asks = plan.peopleQuestions.length > 0 || plan.techQuestions.length > 0 || plan.areaQuestions.length > 0 || plan.rowQuestions.length > 0;
  const toMatch = plan.rows.filter((r) => r.alike.length && !r.choice).length;
  const waiting = plan.blocking - toMatch;
  const known = await prisma.application.findMany({ where: { archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const toApply = plan.counts.new + plan.counts.update;
  const unanswered = plan.blocking;
  const canApply = !plan.mappingIssues.length && !unanswered && toApply > 0;
  const examples = (col: number) => rows.slice(map.headerRow + 1).map((r) => r[col] ?? "").filter(Boolean).slice(0, 3);

  return (
    <div className="pb-24">
      <FormHeader in={{ href: "/data", label: "Add data" }} title={run.fileName} sub={`Uploaded ${ago(run.createdAt, today)}. Nothing in Atlas has changed yet.${last && run.feed ? ` Read as a newer copy of “${run.feed.name}”, last loaded ${fullDate(calendarDay(last.appliedAt!))}.` : ""}`} />

      {error && <p role="alert" className="mb-5 rounded-[10px] border border-risk-line bg-risk-bg px-3.5 py-2.5 text-[13.5px] text-risk-ink">{error}</p>}

      {/* ── Columns ── */}
      <Panel title="1 · Columns" sub="What each column in your sheet holds. Atlas remembers your choices for the next upload." className="mb-5">
        {/* Keyed by what's saved: React resets a form after its action to the defaults it was
            first drawn with, so a fresh form is needed to show the saved choices. */}
        <form key={JSON.stringify(run.columnMap)} action={saveColumns} data-review>
          <input type="hidden" name="id" value={run.id} />
          <div className="mb-4 flex flex-wrap items-end gap-4 text-[13px]">
            {sheets.length > 1 && (
              <label className="flex flex-col gap-1">
                <span className="lbl">Sheet</span>
                <select name="sheet" defaultValue={map.sheet} className="field max-w-full">
                  {sheets.map((s, i) => <option key={i} value={i}>{s.name} ({plural(Math.max(0, s.rows.length - 1), "row")})</option>)}
                </select>
              </label>
            )}
            {sheets.length === 1 && <input type="hidden" name="sheet" value={0} />}
            <label className="flex flex-col gap-1">
              <span className="lbl">Headers are in</span>
              <select name="headerRow" defaultValue={map.headerRow} className="field w-full max-w-[420px]">
                {rows.slice(0, 20).map((r, i) => (
                  <option key={i} value={i}>Row {i + 1}: {r.filter(Boolean).slice(0, 3).join(" · ").slice(0, 60) || "(empty)"}</option>
                ))}
              </select>
            </label>
            <span className="pb-2 text-mute">{plural(Math.max(0, rows.length - map.headerRow - 1), "row")} below the headers</span>
          </div>
          <div className="overflow-x-auto rounded-[10px] border border-line">
            <table className="w-full min-w-[560px] text-[13px]">
              <thead>
                <tr className="bg-panel-2 text-left">
                  <th className="lbl px-3 py-2 font-medium">Your column</th>
                  <th className="lbl px-3 py-2 font-medium">Examples</th>
                  <th className="lbl w-[240px] px-3 py-2 font-medium">Goes to</th>
                </tr>
              </thead>
              <tbody>
                {headers.map((h, i) => (
                  <tr key={i} className="border-t border-line">
                    <td className="px-3 py-2 font-medium">{h || <span className="text-faint">Column {i + 1} (no header)</span>}</td>
                    <td className="max-w-0 truncate px-3 py-2 font-mono text-[12px] text-mute" title={examples(i).join("\n")}>{examples(i).join(" · ") || "—"}</td>
                    <td className="px-3 py-1.5">
                      <select name={`col_${i}`} defaultValue={choice(i)} className={`field w-full ${choice(i) ? "" : "text-faint"}`} aria-label={`What “${h || `column ${i + 1}`}” holds`}>
                        <option value="">Ignore</option>
                        <option value={addedChoice(NEW_FIELD)}>Keep as a new field</option>
                        {added.length > 0 && (
                          <optgroup label="Fields you added">
                            {added.map((f) => <option key={f.key} value={addedChoice(f.key)}>{f.label}</option>)}
                          </optgroup>
                        )}
                        {GROUPS.map((g) => (
                          <optgroup key={g} label={g}>
                            {FIELDS.filter((f) => f.group === g).map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                          </optgroup>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button className="btn">Update the review</button>
            {headers.some((h, i) => h.trim() && !choice(i)) && (
              <button name="keep" value="rest" className="btn">Keep the ignored columns as new fields</button>
            )}
            <span className="text-[13px] text-mute">Changing the sheet or the header row guesses the columns again.</span>
          </div>
        </form>
        {plan.newFields.length > 0 && (
          <div key={`types-${JSON.stringify(run.decisions)}`} className="mt-5 border-t border-line pt-4">
            <p className="mb-3 text-[14px] text-ink-2">New facts to keep about every app, ready to filter and report on once applied. Check what kind of answer each holds:</p>
            <div className="grid grid-cols-1 gap-x-6 gap-y-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {plan.newFields.map((f) => (
                <label key={f.key} className="flex items-center gap-3 text-[14px]">
                  <span className="min-w-0 flex-1 truncate" title={f.label}>{f.label}</span>
                  <select form="answers" name={`f:${f.column}`} defaultValue={`type:${f.type}`} className="field w-[170px] flex-none py-1.5">
                    {FIELD_TYPES.map((t) => <option key={t} value={`type:${t}`}>{TYPE_LABEL[t]}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <button form="answers" className="btn mt-4">Save answers</button>
          </div>
        )}
        {plan.dateColumns.length > 0 && (
          <div key={`dates-${JSON.stringify(run.decisions)}`} className="mt-5 flex flex-col gap-2 border-t border-line pt-4 text-[14px]">
            {plan.dateColumns.map((d) => (
              <label key={d.key} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <span>{d.label}: “{d.example}” is read as</span>
                <select form="answers" name={`d:${d.key}`} defaultValue={d.order} className="field py-1.5">
                  <option value="mdy">{fullDate(new Date(d.mdy))} (month first)</option>
                  <option value="dmy">{fullDate(new Date(d.dmy))} (day first)</option>
                </select>
                <span className={`text-[13px] ${d.sure ? "text-mute" : "text-watch"}`}>{d.sure ? "Like the other dates in this column." : "Nothing in this column settles it, so please check."}</span>
              </label>
            ))}
          </div>
        )}
        {plan.refused.map((x) => (
          <p key={x.label} className="mt-3 text-[14px] text-watch">
            {x.label}: {plural(x.values.length, "answer")} can&apos;t be saved as this kind: {x.values.slice(0, 8).join(", ")}{x.values.length > 8 ? ` and ${x.values.length - 8} more` : ""}.{x.isNew && " Pick Short text above to keep them as they are written."}
          </p>
        ))}
        {plan.mappingIssues.map((m) => <p key={m} className="mt-3 text-[13.5px] text-watch">{m}</p>)}
      </Panel>

      {!plan.mappingIssues.length && (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <Stat label="New apps" value={plan.counts.new} />
            <Stat label="Updated" value={plan.counts.update} />
            <Stat label="No change" value={plan.counts.same} />
            <Stat label="Skipped rows" value={plan.counts.skipped} tone={plan.counts.skipped ? "warn" : undefined} />
            <Stat label="New people" value={plan.counts.newPeople} />
            <Stat label="Open positions" value={plan.counts.openPositions} sub="in the file" />
          </div>

          <form id="answers" key={JSON.stringify(run.decisions)} action={saveDecisions} data-review>
          <input type="hidden" name="id" value={run.id} />
          {gone.length > 0 && (
            <Panel title="In the last copy, not in this one" sub={plural(gone.length, "app")} className="mb-5 !border-warn-line">
              <p className="mb-3 text-[14px] text-ink-2">What the last copy said about these stays. If they are gone for good, archive them on their own page.</p>
              <div className="flex flex-wrap gap-1.5">{gone.map((g) => <Link key={g.code} href={appHref(g.code)} className="chip hover:text-ink">{g.name}</Link>)}</div>
            </Panel>
          )}
          {/* ── Questions ── */}
          {asks && (
            <Panel
              title="2 · Questions"
              sub={waiting ? <span className="text-watch">{plural(waiting, "question")} to settle before applying</span> : "Answers are saved as other spellings, so the next import knows them."}
              className="mb-5"
            >
              <div>
                {plan.rowQuestions.length > 0 && (
                  <div className="mb-5">
                    <h3 className="mb-2 text-[14px] font-semibold">Listed more than once, with different answers. Which row counts?</h3>
                    <div className="flex flex-col gap-2">
                      {plan.rowQuestions.map((q) => (
                        <Ask key={q.key} name={`r:${q.key}`} text={q.name} answer={q.answer ? `row:${q.answer}` : null} stacked options={q.rows.map((r) => ({ value: `row:${r.row}`, label: `Row ${r.row}. ${r.says}` }))} />
                      ))}
                    </div>
                  </div>
                )}
                {plan.areaQuestions.length > 0 && (
                  <div className="mb-5">
                    <h3 className="mb-2 text-[14px] font-semibold">Is this {lower(v.businessArea)} already there under another name?</h3>
                    <div className="flex flex-col gap-2">
                      {plan.areaQuestions.map((q) => <Ask key={q.key} name={`b:${q.key}`} text={q.text} answer={q.answer} options={q.options} />)}
                    </div>
                  </div>
                )}
                {plan.peopleQuestions.length > 0 && (
                  <div className="mb-5">
                    <h3 className="lbl mb-2">Is this someone already known?</h3>
                    <div className="flex flex-col gap-2">
                      {plan.peopleQuestions.map((q) => (
                        <Ask key={q.key} name={`p:${q.key}`} text={q.text} note={`row${q.rows.length > 1 ? "s" : ""} ${q.rows.join(", ")}`} answer={q.answer} options={q.options} />
                      ))}
                    </div>
                  </div>
                )}
                {plan.techQuestions.length > 0 && (
                  <div className="mb-4">
                    <h3 className="lbl mb-2">Technology Atlas doesn&apos;t recognize</h3>
                    <div className="overflow-x-auto rounded-[10px] border border-line">
                      <table className="w-full min-w-[640px] text-[13px]">
                        <tbody>
                          {plan.techQuestions.map((q) => (
                            <tr key={q.key} className="border-t border-line first:border-0">
                              <td className="w-[240px] px-3 py-2 font-mono text-[12.5px]">{q.text}</td>
                              <td className="max-w-0 truncate px-3 py-2 text-mute" title={q.apps.join(", ")}>{q.apps.slice(0, 3).join(", ")}{q.apps.length > 3 ? ` +${q.apps.length - 3}` : ""}</td>
                              <td className="w-[300px] px-3 py-1.5">
                                <select name={`t:${q.key}`} defaultValue={q.answer} className="field w-full" aria-label={`What “${q.text}” is`}>
                                  <option value="skip">Keep as text only</option>
                                  <optgroup label="Add as a new technology">
                                    {[q.suggestion, ...Object.keys(CATEGORY_LABEL).filter((k) => k !== q.suggestion)].map((k) => (
                                      <option key={k} value={`new:${k}`}>New {CATEGORY_LABEL[k]!.toLowerCase()}</option>
                                    ))}
                                  </optgroup>
                                  {Object.keys(CATEGORY_LABEL).map((cat) => {
                                    const list = techs.filter((t) => t.category === cat);
                                    return list.length ? (
                                      <optgroup key={cat} label={`Same as… (${CATEGORY_LABEL[cat]!.toLowerCase()})`}>
                                        {list.map((t) => <option key={t.id} value={`alias:${t.id}`}>{t.name}</option>)}
                                      </optgroup>
                                    ) : null;
                                  })}
                                </select>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="mt-2 text-[12.5px] text-mute">Kept as text, it shows on the app&apos;s Technology tab and can be searched, but gets no support dates.</p>
                  </div>
                )}
                <button className="btn">Save answers</button>
              </div>
            </Panel>
          )}

          {/* ── Review ── */}
          <Panel
            title={`${asks ? "3" : "2"} · Review`}
            sub={toMatch ? <span className="text-watch">{plural(toMatch, "app name")} like one already in Atlas. Say whether each is the same.</span> : "Every change, row by row. Leave out any row you don't want."}
            action={
              <nav className="flex gap-1.5">
                {SHOW.map((s) => (
                  <Link key={s.key} href={`/import/${run.id}?show=${s.key}`} aria-current={s.key === showKey ? "page" : undefined} className={s.key === showKey ? "chip chip-accent" : "chip hover:text-ink"}>
                    {s.label}
                  </Link>
                ))}
              </nav>
            }
            className="mb-5"
          >
            {shown.length === 0 ? (
              <p className="text-[13.5px] text-mute">{!plan.rows.length ? "There are no rows under the headers, so there is nothing to bring in." : showKey === "issues" ? "No row needs a look." : "Every row already matches Atlas."}</p>
            ) : (
              <div>
              {replaces > 0 && (
                <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-[10px] bg-well px-4 py-3 text-[14px]">
                  <span>{plural(replaces, "value")} already in Atlas {replaces === 1 ? "differs" : "differ"} from this file.</span>
                  <label className="flex cursor-pointer items-center gap-2"><input type="radio" name="overwrite" value="file" defaultChecked={!keeping} className="accent-[var(--color-accent)]" />Use the file&apos;s</label>
                  <label className="flex cursor-pointer items-center gap-2"><input type="radio" name="overwrite" value="keep" defaultChecked={keeping} className="accent-[var(--color-accent)]" />Keep Atlas&apos;s, only fill in what is missing</label>
                </div>
              )}
              <div className="overflow-x-auto rounded-[10px] border border-line">
                <table className="w-full min-w-[860px] text-[13px]">
                  <thead>
                    <tr className="bg-panel-2 text-left">
                      <th className="lbl w-[60px] px-3 py-2 font-medium">Row</th>
                      <th className="lbl w-[200px] px-3 py-2 font-medium">App</th>
                      <th className="lbl w-[110px] px-3 py-2 font-medium">Result</th>
                      <th className="lbl px-3 py-2 font-medium">What happens</th>
                      <th className="lbl w-[230px] px-3 py-2 font-medium">Your choice</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((r) => (
                      <tr key={r.row} className={`border-t border-line align-top ${r.alike.length && !r.choice ? "bg-warn-soft" : ""}`}>
                        <td className="px-3 py-2.5 font-mono text-[12px] text-faint">{r.row}</td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium">{r.name || <span className="text-faint">No name</span>}</div>
                          {r.code && <div className="font-mono text-[11.5px] text-faint">{r.code}</div>}
                        </td>
                        <td className="px-3 py-2.5"><span className={ROW_CHIP[r.status][0]}>{ROW_CHIP[r.status][1]}</span></td>
                        <td className="px-3 py-2.5">
                          {r.status === "new" && <div className="text-ink-2">Added to Atlas{r.write?.area && "newName" in r.write.area ? ` under a new area, ${r.write.area.newName}` : ""}</div>}
                          {r.changes.map((c) => <div key={c} className="text-ink-2">{c}</div>)}
                          {r.assumed.length > 0 && <div className="text-mute">Not in the file, so assumed: {r.assumed.join(", ")}</div>}
                          {r.status === "same" && !r.issues.length && <div className="text-faint">{r.blanks.length || r.kept.length ? "Nothing to change" : "Already matches Atlas"}</div>}
                          {r.issues.map((x) => <div key={x} className="text-watch">{x}</div>)}
                          {r.kept.length > 0 && <div className="text-mute">Different in the file, Atlas keeps its own: {r.kept.join(", ")}</div>}
                          {r.blanks.length > 0 && <div className="text-mute">Blank in the file, kept: {r.blanks.join(", ")}</div>}
                          {r.leftOut.length > 0 && <div className="text-mute">{removing ? "Removed" : "Not in this file, kept"}: {r.leftOut.join(", ")}</div>}
                        </td>
                        <td className="px-3 py-1.5">
                          {r.key && (shown.find((x) => x.key === r.key && x.status !== "skipped") ?? shown.find((x) => x.key === r.key)) === r && ( /* rows of one app share one answer */
                            <select name={`a:${r.key}`} defaultValue={r.choice ?? (r.alike.length ? "" : "auto")} className={`field w-full ${r.alike.length && !r.choice ? "border-warn-line" : ""}`} aria-label={`What to do with row ${r.row}, ${r.name}`}>
                              {r.alike.length > 0 && !r.choice && <option value="" disabled>Is it the same as…</option>}
                              {r.alike.length > 0 && r.choice === null ? null : <option value="auto">{r.status === "skipped" && r.choice !== "skip" ? "Leave it out" : "Bring it in"}</option>}
                              {r.choice?.startsWith("same:") && !r.alike.length && <option value={r.choice}>Same as {r.name}</option>}
                              {r.alike.map((a) => <option key={a.id} value={`same:${a.id}`}>Same as {a.name}</option>)}
                              {(r.alike.length > 0 || r.status === "skipped" || r.choice === "new") && <option value="new">{r.status === "skipped" ? "Bring it in as an app" : "Add as a new app"}</option>}
                              {(r.status !== "skipped" || r.choice === "skip") && <option value="skip">Leave it out</option>}
                              {(r.status === "new" || r.choice?.startsWith("same:")) && (
                                <optgroup label="Same as another app">
                                  {known.filter((k) => !r.alike.some((a) => a.id === k.id) && r.choice !== `same:${k.id}`).map((k) => <option key={k.id} value={`same:${k.id}`}>{k.name}</option>)}
                                </optgroup>
                              )}
                            </select>
                          )}
                          {r.replaces > 0 && shown.find((x) => x.key === r.key && x.replaces > 0) === r && (
                            <select name={`k:${r.key}`} defaultValue={given.keeps?.[r.key] ?? "auto"} className="field mt-1.5 w-full" aria-label={`Where row ${r.row}, ${r.name}, differs from Atlas`}>
                              <option value="auto">{keeping ? "Keep Atlas’s values" : "Use the file’s values"}</option>
                              {keeping ? <option value="file">Use the file’s values</option> : <option value="keep">Keep Atlas’s values</option>}
                            </select>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button className="btn mt-4">Save answers</button>
              </div>
            )}
          </Panel>

          {plan.counts.leftOut > 0 && (
            <Panel title={removing ? "Will be removed" : "In Atlas, not on these rows"} sub={`${plural(plan.counts.leftOut, "person, position or technology", "people, positions and technologies")} on ${plural(plan.rows.filter((r) => r.leftOut.length).length, "app")}`} className={`mb-5 ${removing ? "border-risk-line" : ""}`}>
              <div>
                <p className="mb-3 text-[14px] text-ink-2">These are recorded on apps in this file, but their rows don&apos;t name them.</p>
                <ul className="mb-4 max-h-[220px] overflow-y-auto text-[14px]">
                  {plan.rows.filter((r) => r.leftOut.length).map((r) => (
                    <li key={r.row} className="border-b border-line py-2 last:border-0"><b className="font-medium">{r.name}</b>: <span className={removing ? "text-critical" : "text-mute"}>{r.leftOut.join(", ")}</span></li>
                  ))}
                </ul>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[14px]">
                  <label className="flex cursor-pointer items-center gap-2"><input type="radio" name="removals" value="keep" defaultChecked={!removing} className="accent-[var(--color-accent)]" />Keep them</label>
                  <label className="flex cursor-pointer items-center gap-2"><input type="radio" name="removals" value="remove" defaultChecked={removing} className="accent-[var(--color-accent)]" />Remove them: this file is the full list</label>
                  <button className="btn">Save answers</button>
                </div>
              </div>
            </Panel>
          )}
          </form>

          <div className="mb-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Panel title="Also added" sub="Created when you apply">
              <dl className="grid grid-cols-[140px_1fr] gap-y-2 text-[13.5px]">
                <dt className="text-mute">{v.businessAreas}</dt>
                <dd>{plan.newAreas.join(", ") || <span className="text-faint">none</span>}</dd>
                <dt className="text-mute">{v.people}</dt>
                <dd>{plan.newPeople.map((p) => p.fullName).join(", ") || <span className="text-faint">none</span>}</dd>
                <dt className="text-mute">Technologies</dt>
                <dd>{plan.newTech.map((t) => t.name).join(", ") || <span className="text-faint">none</span>}</dd>
              </dl>
            </Panel>
            <Panel title="In Atlas, not in this file" sub={plural(plan.missing.length, "app")}>
              {plan.missing.length === 0 ? (
                <p className="text-[13.5px] text-mute">Every app in Atlas is in this file.</p>
              ) : (
                <>
                  <p className="mb-3 text-[13px] text-mute">Nothing is deleted. Archive these yourself if they&apos;re gone.</p>
                  <div className="flex max-h-[150px] flex-wrap gap-1.5 overflow-y-auto">
                    {plan.missing.map((m) => (
                      <Link key={m.code} href={appHref(m.code)} className="chip hover:text-ink">{m.name}</Link>
                    ))}
                  </div>
                </>
              )}
            </Panel>
          </div>
        </>
      )}

      {/* ── Apply ── */}
      <div className="fixed right-0 bottom-0 left-0 lg:left-[232px] z-10 border-t border-line bg-bg/95 px-4 py-3.5 sm:px-8 backdrop-blur">
        <div className="flex flex-wrap items-center gap-3">
          <div className="text-[13.5px]">
            {plan.mappingIssues.length ? (
              <span className="text-watch">Choose the app name column first.</span>
            ) : unanswered ? (
              <span className="text-watch">Answer {plural(unanswered, "question")} above, then save.</span>
            ) : toApply ? (
              <span>
                Ready: <b>{plan.counts.new}</b> new, <b>{plan.counts.update}</b> updated{plan.counts.skipped ? <span className="text-mute">, {plural(plan.counts.skipped, "row")} skipped</span> : ""}
                {removing && plan.counts.leftOut > 0 && <b className="text-critical">, {plan.counts.leftOut} removed</b>}.
              </span>
            ) : (
              <span className="text-mute">
                {!plan.rows.length ? "There are no rows under the headers." : headers.some((h, i) => h.trim() && !choice(i)) ? "Nothing new in the columns you chose. The ignored ones aren't saved unless you keep them as fields." : "Nothing to change: Atlas already matches this file."}
              </span>
            )}
          </div>
          <form action={discardImport} className="ml-auto">
            <input type="hidden" name="id" value={run.id} />
            <button className="btn">Discard</button>
          </form>
          <form action={applyImport} className="flex items-center gap-3">
            <input type="hidden" name="id" value={run.id} />
            <ApplyButton label={`Apply ${toApply ? plural(toApply, "change") : ""}`.trim()} disabled={!canApply} />
          </form>
        </div>
      </div>
    </div>
  );
}

/** One question with its answers side by side, marked until it is answered. */
function Ask({ name, text, note, options, answer, stacked = false }: { name: string; text: string; note?: string; options: { value: string; label: string }[]; answer: string | null; stacked?: boolean }) {
  return (
    <fieldset className={`rounded-[10px] border p-3 ${answer ? "border-line" : "border-warn-line bg-warn-soft"}`}>
      <legend className="sr-only">{text}</legend>
      <div className="mb-2 text-[14px]">
        <span className="font-semibold">{text}</span>
        {note && <span className="text-mute">, {note}</span>}
      </div>
      <div className={`flex gap-x-5 gap-y-2 text-[13.5px] ${stacked ? "flex-col" : "flex-wrap"}`}>
        {options.map((o) => (
          <label key={o.value} className="flex cursor-pointer items-start gap-2">
            <input type="radio" name={name} value={o.value} defaultChecked={answer === o.value} className="mt-0.5 accent-[var(--color-accent)]" />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
