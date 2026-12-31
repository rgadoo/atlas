"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { appHref } from "@/lib/format";
import { parseDate, type FieldType } from "@/lib/facts/values";
import { ActionForm } from "@/components/form-kit";
import { INPUT } from "@/components/fields";
import { saveAnswersAction } from "../actions";

type Row = { id: string; code: string; name: string; value: string; note?: string };
type Fact = { key: string; label: string; type: FieldType; choices: { value: string; label: string }[] | null; required: boolean };

/** A list of apps with one box each. Only the boxes that changed are sent; pasting several lines fills downwards. */
export function AnswerGrid({ field, apps, saved, feeds, from, back, appLabel, empty }: { field: Fact; apps: Row[]; feeds: string[]; from: string; back: string; appLabel: string; empty: string; /** What Atlas has now, for every app and not only those the filters show. */ saved: Record<string, string> }) {
  const [typed, setTyped] = useState<Record<string, { value: string; was: string }>>({});
  // What was typed counts until that app's saved answer changes, so it survives a filter and ends with a save.
  const now = (id: string) => (typed[id] && typed[id].was === saved[id] && typed[id].value.trim() !== typed[id].was ? typed[id].value : null);
  const changed = Object.keys(typed).flatMap((id) => (now(id) === null ? [] : [{ id, value: now(id)!, was: typed[id]!.was }]));
  const hidden = changed.filter((c) => !apps.some((a) => a.id === c.id)).length;
  const set = (more: Record<string, string>) => setTyped((t) => ({ ...t, ...Object.fromEntries(Object.entries(more).map(([id, value]) => [id, { value, was: saved[id] ?? "" }])) }));
  const unsaved = changed.length > 0;
  const [same, setSame] = useState("");
  const empties = apps.filter((a) => !(now(a.id) ?? saved[a.id]));
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  return (
    <ActionForm action={saveAnswersAction} submit={unsaved ? `Save ${changed.length} ${changed.length === 1 ? "answer" : "answers"}` : "Save"} back={back} cancel="/data/type" bar="sticky" disabled={!unsaved} version={JSON.stringify(typed)} note={hidden > 0 && `${hidden} of them hidden by the filters`}>
      <input type="hidden" name="field" value={field.key} />
      <input type="hidden" name="answers" value={JSON.stringify(changed)} />
      <label className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[14px]">
        <span className="text-ink-2">Where did you get these?</span>
        <input name="from" list="feeds" defaultValue={from} maxLength={80} autoComplete="off" placeholder="Optional: a source, a meeting, a person" className={`${INPUT} max-w-[320px] py-1.5`} />
        <datalist id="feeds">{feeds.map((f) => <option key={f} value={f} />)}</datalist>
      </label>
      {field.type !== "long_text" && empties.length > 1 && (
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[14px]">
          <span className="text-ink-2">Same answer for many?</span>
          {field.choices ? (
            <select aria-label="Answer for every empty one" value={same} onChange={(e) => setSame(e.target.value)} className={`${INPUT} max-w-[240px] py-1.5`}>
              <option value="">Pick an answer</option>
              {field.choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          ) : (
            <input aria-label="Answer for every empty one" type={field.type === "date" ? "date" : "text"} maxLength={300} value={same} onChange={(e) => setSame(e.target.value)} autoComplete="off" className={`${INPUT} max-w-[240px] py-1.5`} />
          )}
          <button type="button" className="btn" disabled={!same.trim()} onClick={() => set(Object.fromEntries(empties.map((a) => [a.id, same])))}>Fill the {empties.length} empty ones</button>
        </div>
      )}
      <div className="panel overflow-hidden">
        {apps.length === 0 && <p className="p-5 text-[14px] text-mute">{empty}</p>}
        {apps.map((a, i) => {
          const isChanged = now(a.id) !== null;
          const value = typed[a.id]?.was === a.value ? typed[a.id]!.value : a.value;
          const props = {
            "aria-label": `${field.label} for ${a.name}`,
            value,
            className: `${INPUT} py-1.5 ${isChanged ? "!border-accent" : ""}`,
          };
          return (
            <div key={a.id} className="grid grid-cols-1 items-start gap-x-6 gap-y-1.5 border-b border-line px-5 py-2.5 last:border-0 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <div className="min-w-0 pt-1">
                <Link href={appHref(a.code)} target="_blank" title={`Open this ${appLabel.toLowerCase()} in a new tab`} className="text-[14px] font-medium hover:text-accent-ink">{a.name}</Link>
                {a.note && <span className="block truncate text-[12.5px] text-faint">{a.note}</span>}
              </div>
              {field.choices ? (
                <select {...props} onChange={(e) => set({ [a.id]: e.target.value })}>
                  {(!field.required || !value) && <option value="">Not known</option>}
                  {field.choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              ) : field.type === "long_text" ? (
                <textarea {...props} rows={value.length > 90 ? 3 : 1} maxLength={5000} onChange={(e) => set({ [a.id]: e.target.value })} />
              ) : (
                <input
                  {...props}
                  // A date box can only show a finished date; anything else pasted in must stay visible.
                  type={field.type === "date" && (!value || parseDate(value) === value) ? "date" : "text"}
                  inputMode={field.type === "number" ? "decimal" : undefined}
                  maxLength={field.type === "link" ? 1000 : 300}
                  autoComplete="off"
                  onChange={(e) => set({ [a.id]: e.target.value })}
                  // Enter moves down the list instead of saving half of it.
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    (e.currentTarget.closest(".panel")?.querySelectorAll("input")[i + 1] as HTMLInputElement | undefined)?.focus();
                  }}
                  onPaste={(e) => {
                    const lines = e.clipboardData.getData("text").replace(/\r?\n$/, "").split(/\r?\n/);
                    if (lines.length < 2) return;
                    e.preventDefault();
                    set(Object.fromEntries(lines.slice(0, apps.length - i).map((l, n) => [apps[i + n]!.id, field.type === "date" ? (parseDate(l.trim()) ?? l.trim()) : l.trim()])));
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
    </ActionForm>
  );
}
