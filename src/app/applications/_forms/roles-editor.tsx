"use client";

import { useState } from "react";
import { ActionForm } from "@/components/form-kit";
import { OpenedWith } from "@/components/fresh";
import { INPUT } from "@/components/fields";
import { isContactRole } from "@/lib/contacts";
import { saveRolesAction } from "./actions";

type Entry = { role: string; personId: string | null; positionId: string | null; newPosition?: string | null; newPerson?: string | null; isPrimary: boolean };
type Person = { id: string; name: string; hint: string };
type Position = { id: string; title: string };

/** One group per role: who is in it, who is the main person, and a picker to add someone or an open position. */
export function RolesEditor({
  appId,
  roles,
  people,
  positions,
  initial,
  was,
  back,
  only,
}: {
  appId: string;
  roles: { key: string; label: string }[];
  people: Person[];
  positions: Position[];
  initial: Entry[];
  was: string;
  back: string;
  /** The one role this form is about; the others are neither shown nor touched. */
  only?: string;
}) {
  const [entries, setEntries] = useState<Entry[]>(initial);
  // Names being typed, by role. Pressing Save without Add keeps them too.
  const [typing, setTyping] = useState<Record<string, Typing | undefined>>({});
  const typed = roles.flatMap((r) => (typing[r.key]?.title.trim() ? [toEntry(typing[r.key]!, r.key, !entries.some((e) => e.role === r.key))] : []));
  const sent = JSON.stringify([...entries, ...typed]);
  const name = (e: Entry) =>
    e.personId ? (people.find((p) => p.id === e.personId)?.name ?? "Removed person") : e.positionId ? (positions.find((p) => p.id === e.positionId)?.title ?? "Closed position") : (e.newPerson ?? e.newPosition ?? "");
  const update = (next: Entry[]) => setEntries(next);

  return (
    <ActionForm action={saveRolesAction} submit="Save" version={sent} back={back}>
      <input type="hidden" name="appId" value={appId} />
      <OpenedWith value={was} />
      <input type="hidden" name="entries" value={sent} />
      {only && <input type="hidden" name="only" value={only} />}
      <div className="flex flex-col divide-y divide-line">
        {roles.map((r) => {
          const mine = entries.filter((e) => e.role === r.key);
          const paired = isContactRole(r.key);
          const chosen = mine.some((e) => e.isPrimary);
          return (
            <div key={r.key} className={only ? "" : "grid grid-cols-1 gap-x-4 gap-y-2 py-3 first:pt-0 sm:grid-cols-[180px_1fr]"}>
              {!only && <div className="pt-1.5 text-[13.5px] font-medium text-ink-2">{r.label}</div>}
              <div className="flex flex-col gap-2">
                {paired && mine.length > 1 && <p className="text-[13px] text-mute">Pick the main person. Everyone else is a backup.</p>}
                {mine.map((e) => {
                  const open = !e.personId && !e.newPerson;
                  return (
                    <div key={`${e.personId ?? e.positionId ?? e.newPosition ?? `new:${e.newPerson}`}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[9px] border border-line bg-panel-2 px-3 py-1.5 text-[13.5px]">
                      <span className={open ? "text-watch" : "text-ink"}>{open ? `Open position: ${name(e)}` : name(e)}{e.newPerson ? <span className="ml-1.5 text-[12.5px] text-faint">new</span> : null}</span>
                      <label className="ml-auto flex items-center gap-1.5 text-[12.5px] text-mute">
                        <input
                          type="radio"
                          name={`primary-${r.key}`}
                          checked={e.isPrimary}
                          onChange={() => update(entries.map((x) => (x.role === r.key ? { ...x, isPrimary: x === e } : x)))}
                          className="accent-[var(--color-accent)]"
                        />
                        {!paired ? "Lead" : e.isPrimary ? "Main person" : chosen ? "Backup" : "Main person"}
                      </label>
                      <button type="button" aria-label={`Remove ${name(e)} from ${r.label}`} onClick={() => {
                        // With the main person gone, the first backup takes over.
                        const rest = entries.filter((x) => x !== e);
                        const next = paired && e.isPrimary ? (rest.find((x) => x.role === r.key && (x.personId || x.newPerson)) ?? rest.find((x) => x.role === r.key)) : undefined;
                        update(rest.map((x) => (x === next ? { ...x, isPrimary: true } : x)));
                      }} className="flex size-8 flex-none cursor-pointer items-center justify-center rounded-[7px] text-[16px] text-mute hover:bg-raise hover:text-critical">
                        ×
                      </button>
                    </div>
                  );
                })}
                <Adder
                  typing={typing[r.key] ?? null}
                  setTyping={(t) => setTyping((now) => ({ ...now, [r.key]: t ?? undefined }))}
                  label={r.label}
                  people={people.filter((p) => !mine.some((e) => e.personId === p.id))}
                  positions={positions.filter((p) => !mine.some((e) => e.positionId === p.id))}
                  onAdd={(e) => {
                    // The same new name twice is one person.
                    const same = (x: Entry) => !!e.newPerson && x.newPerson?.toLowerCase() === e.newPerson.toLowerCase();
                    if (!mine.some(same)) update([...entries, { ...e, role: r.key, isPrimary: mine.length === 0 }]);
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </ActionForm>
  );
}

type Typing = { kind: "person" | "position"; title: string };
const toEntry = ({ kind, title }: Typing, role: string, isPrimary: boolean): Entry => ({ role, personId: null, positionId: null, isPrimary, ...(kind === "person" ? { newPerson: title.trim() } : { newPosition: title.trim() }) });

function Adder({ label, people, positions, typing, setTyping, onAdd }: { label: string; people: Person[]; positions: Position[]; typing: Typing | null; setTyping: (t: Typing | null) => void; onAdd: (e: Omit<Entry, "role" | "isPrimary">) => void }) {
  const stop = () => setTyping(null);
  const add = () => {
    if (typing?.title.trim()) onAdd(toEntry(typing, "", false));
    stop();
  };
  if (typing)
    return (
      <div className="flex gap-2">
        <input
          autoFocus
          value={typing.title}
          onChange={(e) => setTyping({ ...typing, title: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            } else if (e.key === "Escape") stop();
          }}
          maxLength={120}
          placeholder={typing.kind === "person" ? "Full name" : "Title of the open position"}
          aria-label={typing.kind === "person" ? `Name of a new person for ${label}` : `Title of a new open position for ${label}`}
          className={`${INPUT} py-1.5 text-[13.5px]`}
        />
        <button type="button" className="btn" disabled={!typing.title.trim()} onClick={add}>
          Add
        </button>
        <button type="button" className="btn" onClick={stop}>
          Never mind
        </button>
      </div>
    );
  return (
    <select
      value=""
      aria-label={`Add to ${label}`}
      onChange={(e) => {
        const v = e.target.value;
        if (v === "new" || v === "new-person") setTyping({ kind: v === "new" ? "position" : "person", title: "" });
        else if (v.startsWith("person:")) onAdd({ personId: v.slice(7), positionId: null });
        else if (v.startsWith("position:")) onAdd({ personId: null, positionId: v.slice(9) });
      }}
      className={`${INPUT} max-w-[340px] cursor-pointer py-1.5 text-[13.5px] text-mute`}
    >
      <option value="">+ Add…</option>
      <optgroup label="People">
        <option value="new-person">Someone new…</option>
        {people.map((p) => (
          <option key={p.id} value={`person:${p.id}`}>
            {p.name}
            {p.hint ? ` · ${p.hint}` : ""}
          </option>
        ))}
      </optgroup>
      <optgroup label="Open positions">
        {positions.map((p) => (
          <option key={p.id} value={`position:${p.id}`}>
            {p.title}
          </option>
        ))}
        <option value="new">New open position…</option>
      </optgroup>
    </select>
  );
}
