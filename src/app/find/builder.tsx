"use client";

import { PrintButton } from "@/components/print-button";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ActionForm, ConfirmButton } from "@/components/form-kit";
import { Check, Field, INPUT } from "@/components/fields";
import { describe, fromQuery, showFact, toQuery, type Choice, type FactField, type Filter, type Question } from "@/lib/facts/query";
import { deleteViewAction, saveViewAction } from "./actions";

type Panel = { kind: "pick" } | { kind: "filter"; field: string; at: number | null } | { kind: "columns" } | { kind: "save" } | null;
type View = { id: string; name: string; description: string; pinned: boolean };

/** The controls that build a question. Every change goes into the address; the server answers it. */
export function Builder({ query, fields, choices, view, admin }: { query: string; fields: FactField[]; choices: Record<string, Choice[]>; view: View | null; admin: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [panel, setPanel] = useState<Panel>(null);
  const x = useMemo(() => fromQuery(new URLSearchParams(query), fields).question, [query, fields]);
  const byKey = useMemo(() => new Map(fields.map((f) => [f.key, f])), [fields]);
  const [text, setText] = useState(x.q);
  // The word this box last sent, and the one the page last showed. Only a change from outside replaces the text.
  const [sent, setSent] = useState(x.q);
  const [seen, setSeen] = useState(x.q);
  // Follow the address when the search changes from outside (Back, a ready-made question).
  if (x.q !== seen) {
    setSeen(x.q);
    if (x.q !== sent) {
      setText(x.q);
      setSent(x.q);
    }
  }
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  // The newest question asked for, so a change made while an answer loads builds on it.
  const latest = useRef(x);
  useEffect(() => void (latest.current = x), [x]);
  const go = (change: Partial<Question>) => {
    latest.current = { ...latest.current, ...change };
    const q = toQuery(latest.current);
    start(() => router.replace(q ? `/find?${q}` : "/find", { scroll: false }));
  };
  const setFilter = (at: number | null, f: Filter | null) => {
    const list = [...latest.current.filters];
    if (at === null) list.push(...(f ? [f] : []));
    else if (f) list[at] = f;
    else list.splice(at, 1);
    go({ filters: list });
    setPanel(null);
  };
  // The keyboard follows the panel: into it when it opens or changes, back to its button when it closes.
  const box = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const at = panel && `${panel.kind} ${"field" in panel ? panel.field : ""}`;
  useEffect(() => {
    if (at) (box.current?.querySelector<HTMLElement>("input:not([type=hidden]),select,textarea,button") ?? box.current)?.focus();
    else if (document.activeElement === document.body) opener.current?.focus();
  }, [at]);
  const toggle = (p: NonNullable<Panel>) => {
    opener.current = document.activeElement as HTMLElement | null;
    setPanel((now) => (now?.kind === p.kind ? null : p));
  };
  const btn = (on: boolean) => `btn ${on ? "!border-ink" : ""}`;

  return (
    <div className="mb-5 print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={text}
          aria-label="Find a word in any fact"
          placeholder="Contains a word"
          className={`${INPUT} max-w-[320px] flex-[1_1_240px]`}
          onChange={(e) => {
            const v = e.target.value;
            setText(v);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => {
              const q = v.trim().slice(0, 100);
              setSent(q);
              go({ q });
            }, 300);
          }}
        />
        <button type="button" className={btn(panel?.kind === "pick" || panel?.kind === "filter")} aria-expanded={panel?.kind === "pick"} onClick={() => toggle({ kind: "pick" })}>
          + Add a filter
        </button>
        <button type="button" className={btn(panel?.kind === "columns")} aria-expanded={panel?.kind === "columns"} onClick={() => toggle({ kind: "columns" })}>
          Columns · {x.columns.length}
        </button>
        <label className="flex items-center gap-2 text-[13.5px] text-mute">
          Group by
          <select className="field max-w-[190px] py-2" value={x.group ?? ""} onChange={(e) => go({ group: e.target.value || null })}>
            <option value="">Nothing</option>
            <FieldOptions fields={fields.filter((f) => f.kind === "text" || f.kind === "number")} />
          </select>
        </label>
        <div className="ml-auto">
          <button type="button" className={btn(panel?.kind === "save")} aria-expanded={panel?.kind === "save"} onClick={() => toggle({ kind: "save" })}>
            {view ? "Edit saved question" : "Save this question"}
          </button>
        </div>
      </div>

      {(x.filters.length > 0 || x.q) && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {x.filters.map((f, i) => {
            const words = describe(f, byKey.get(f.field)!);
            return (
              <span key={`${i}-${f.field}`} className="chip chip-accent !p-0 text-[13px]">
                <button type="button" className="cursor-pointer py-1.5 pl-3 hover:underline" onClick={() => setPanel({ kind: "filter", field: f.field, at: i })}>
                  {words}
                </button>
                <button type="button" className="cursor-pointer py-1.5 pr-3 pl-1" aria-label={`Remove filter: ${words}`} onClick={() => setFilter(i, null)}>
                  ×
                </button>
              </span>
            );
          })}
          <Link href="/find" className="px-1.5 text-[13px] text-mute hover:text-ink">
            Start again
          </Link>
        </div>
      )}

      {panel && (
        <section
          ref={box}
          tabIndex={-1}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            setPanel(null);
            opener.current?.focus();
          }}
          className="panel mt-3 p-5 outline-none"
          aria-label={panel.kind === "columns" ? "Columns" : panel.kind === "save" ? "Save this question" : "Filter"}>
          {panel.kind === "pick" && <PickField fields={fields} onPick={(field) => setPanel({ kind: "filter", field, at: null })} />}
          {panel.kind === "filter" && (
            <EditFilter
              key={`${panel.field}-${panel.at}`}
              field={byKey.get(panel.field)!}
              options={choices[panel.field]}
              now={panel.at === null ? null : (x.filters[panel.at] ?? null)}
              onDone={(f) => setFilter(panel.at, f)}
              onCancel={() => setPanel(null)}
            />
          )}
          {panel.kind === "columns" && <PickColumns key={x.columns.join()} fields={fields} now={x.columns} onDone={(columns) => (go({ columns }), setPanel(null))} />}
          {panel.kind === "save" &&
            (admin ? (
              <div className="max-w-[560px]">
                <ActionForm key={view?.id ?? "new"} action={saveViewAction} submit={view ? "Save changes" : "Save question"}>
                  {view && <input type="hidden" name="id" value={view.id} />}
                  <input type="hidden" name="query" value={query} />
                  <input type="hidden" name="back" value={query ? `/find?${query}` : "/find"} />
                  <div className="flex flex-col gap-4">
                    <Field label="Name">
                      <input name="name" required maxLength={80} defaultValue={view?.name} placeholder="Critical apps without a backup contact" autoComplete="off" className={INPUT} />
                    </Field>
                    <Field label="What it is for" hint="optional">
                      <input name="description" maxLength={200} defaultValue={view?.description} autoComplete="off" className={INPUT} />
                    </Field>
                    <Check name="pinned" label="Show it on the home page" hint="With how many apps match right now. Good for anything you want to see go down to zero." defaultChecked={view?.pinned} />
                  </div>
                </ActionForm>
                {view && (
                  <div className="mt-4">
                    <ConfirmButton action={deleteViewAction} fields={{ id: view.id }} label="Remove this saved question" confirm={`Remove “${view.name}”? The applications themselves don't change.`} />
                  </div>
                )}
              </div>
            ) : (
              <p className="text-[14px] text-mute">
                The address of this page already holds the question: copy it to share or bookmark it. To save it for everyone, turn on editing.{" "}
                <Link className="link" href={`/admin?next=${encodeURIComponent(query ? `/find?${query}` : "/find")}`}>
                  Turn on editing →
                </Link>
              </p>
            ))}
        </section>
      )}
      <p role="status" className="sr-only">{pending ? "Updating" : ""}</p>
    </div>
  );
}

/** Taking the answer away: a file, paper, or a PDF from the browser's print window. */
export function TakeAway({ query }: { query: string }) {
  return (
    <div className="ml-auto flex gap-2 print:hidden">
      <a className="btn" href={`/find/export${query ? `?${query}` : ""}`}>
        Download
      </a>
      <PrintButton />
    </div>
  );
}

const groupsOf = (fields: FactField[]) => [...new Set(fields.map((f) => f.group))].map((g) => ({ name: g, fields: fields.filter((f) => f.group === g) }));

function FieldOptions({ fields }: { fields: FactField[] }) {
  return groupsOf(fields).map((g) => (
    <optgroup key={g.name} label={g.name}>
      {g.fields.map((f) => (
        <option key={f.key} value={f.key}>
          {f.label}
        </option>
      ))}
    </optgroup>
  ));
}

function PickField({ fields, onPick }: { fields: FactField[]; onPick: (key: string) => void }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-x-6 gap-y-5">
      {groupsOf(fields).map((g) => (
        <div key={g.name}>
          <h3 className="mb-1.5 text-[13px] font-semibold text-ink-2">{g.name}</h3>
          <ul>
            {g.fields.map((f) => (
              <li key={f.key}>
                <button type="button" title={f.help} className="w-full cursor-pointer rounded-md py-1 text-left text-[14px] text-accent-ink hover:underline" onClick={() => onPick(f.key)}>
                  {f.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function EditFilter({ field, options, now, onDone, onCancel }: { field: FactField; options?: Choice[]; now: Filter | null; onDone: (f: Filter | null) => void; onCancel: () => void }) {
  const range = field.kind === "number" || field.kind === "date";
  const search = !options;
  const [mode, setMode] = useState<string>(now?.op ?? (range ? "min" : search ? "has" : "is"));
  const [picked, setPicked] = useState<string[]>(now && (now.op === "is" || now.op === "not") ? now.values : []);
  const [typed, setTyped] = useState(now && ["has", "min", "max"].includes(now.op) ? (now.values[0] ?? "") : "");
  const [find, setFind] = useState("");
  const list = mode === "is" || mode === "not";
  const input = mode === "has" || mode === "min" || mode === "max";
  const modes: [string, string][] = [
    ...(options ? ([["is", "Is"], ["not", "Is not"]] as [string, string][]) : []),
    ...(range ? ([["min", field.kind === "date" ? "From" : "At least"], ["max", field.kind === "date" ? "Up to" : "At most"]] as [string, string][]) : ([["has", "Contains"]] as [string, string][])),
    ["filled", "Is known"],
    ["empty", "Is not known"],
  ];
  const shown = (options ?? []).filter((o) => showFact(field, o.value).toLowerCase().includes(find.toLowerCase()));
  const ready = list ? picked.length > 0 : input ? typed.trim() !== "" : true;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onDone({ field: field.key, op: mode as Filter["op"], values: list ? picked : input ? [typed.trim()] : [] });
      }}
    >
      <h3 className="text-[15px] font-semibold">{field.label}</h3>
      {field.help && <p className="mt-0.5 text-[13px] text-mute">{field.help}</p>}
      <div role="radiogroup" aria-label="How to filter" className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
        {modes.map(([k, label]) => (
          <label key={k} className="flex cursor-pointer items-center gap-2 text-[14px]">
            <input type="radio" name="mode" checked={mode === k} onChange={() => setMode(k)} className="accent-[var(--color-accent-ink)]" />
            {label}
          </label>
        ))}
      </div>
      {list && (
        <div className="mt-4">
          {(options?.length ?? 0) > 12 && <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Narrow this list" aria-label="Narrow this list" className={`${INPUT} mb-3 max-w-[280px]`} />}
          <div className="grid max-h-[300px] grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-x-6 overflow-y-auto">
            {shown.map((o) => (
              <label key={o.value} className="flex cursor-pointer items-start gap-2.5 py-1.5 text-[14px]">
                <input type="checkbox" className="mt-0.5 size-4 flex-none accent-[var(--color-accent-ink)]" checked={picked.includes(o.value)} onChange={(e) => setPicked(e.target.checked ? [...picked, o.value] : picked.filter((v) => v !== o.value))} />
                <span className={`min-w-0 break-words ${o.value === "" ? "text-mute italic" : ""}`}>{showFact(field, o.value)}</span>
                <span className="ml-auto pr-2 text-[13px] text-faint">{o.count}</span>
              </label>
            ))}
          </div>
          {mode === "not" && <p className="mt-2 text-[13px] text-mute">Apps where this isn’t known are included, unless you also tick Not known.</p>}
        </div>
      )}
      {input && <input autoFocus type={field.kind === "date" ? "date" : field.kind === "number" ? "number" : "text"} step="any" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label={field.label} className={`${INPUT} mt-4 max-w-[280px]`} />}
      <div className="mt-5 flex gap-2">
        <button disabled={!ready} className="btn btn-pri disabled:opacity-50">
          Show apps
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function PickColumns({ fields, now, onDone }: { fields: FactField[]; now: string[]; onDone: (c: string[]) => void }) {
  const [picked, setPicked] = useState(now);
  const move = (i: number, by: number) => {
    const next = [...picked];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    setPicked(next);
  };
  const label = (k: string) => fields.find((f) => f.key === k)?.label ?? k;
  return (
    <div className="flex flex-wrap gap-8">
      <div className="grid flex-[3_1_440px] grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-x-6 gap-y-5">
        {groupsOf(fields).map((g) => (
          <fieldset key={g.name}>
            <legend className="mb-1.5 text-[13px] font-semibold text-ink-2">{g.name}</legend>
            {g.fields.map((f) => (
              <label key={f.key} className="flex cursor-pointer items-start gap-2.5 py-1 text-[14px]" title={f.help}>
                <input type="checkbox" className="mt-0.5 size-4 flex-none accent-[var(--color-accent-ink)]" checked={picked.includes(f.key)} onChange={(e) => setPicked(e.target.checked ? [...picked, f.key] : picked.filter((k) => k !== f.key))} />
                {f.label}
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      <div className="flex-[1_1_220px]">
        <h3 className="mb-1.5 text-[13px] font-semibold text-ink-2">Order, left to right</h3>
        <ol className="flex flex-col">
          {picked.map((k, i) => (
            <li key={k} className="flex items-center gap-1 border-b border-line py-1 text-[14px]">
              <span className="min-w-0 flex-1">{label(k)}</span>
              <button type="button" disabled={!i} onClick={() => move(i, -1)} aria-label={`Move ${label(k)} earlier`} className="size-7 cursor-pointer rounded-md hover:bg-raise disabled:opacity-30">↑</button>
              <button type="button" disabled={i === picked.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${label(k)} later`} className="size-7 cursor-pointer rounded-md hover:bg-raise disabled:opacity-30">↓</button>
            </li>
          ))}
        </ol>
        <button type="button" className="btn btn-pri mt-4" onClick={() => onDone(picked)}>
          Use these columns
        </button>
      </div>
    </div>
  );
}
