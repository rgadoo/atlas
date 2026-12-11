"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionForm } from "@/components/form-kit";
import { INPUT } from "@/components/fields";
import { saveRolesAction } from "../actions";

type Entry = { role: string; personId: string | null; positionId: string | null; newPosition?: string | null; isPrimary: boolean };
type Person = { id: string; name: string; hint: string };
type Position = { id: string; title: string };

/** One group per role: who is in it, who is the main contact, and a picker to add someone or an open position. */
export function RolesEditor({
  appId,
  roles,
  people,
  positions,
  initial,
  newPersonHref,
}: {
  appId: string;
  roles: { key: string; label: string }[];
  people: Person[];
  positions: Position[];
  initial: Entry[];
  newPersonHref: string;
}) {
  const [entries, setEntries] = useState<Entry[]>(initial);
  const name = (e: Entry) =>
    e.personId ? (people.find((p) => p.id === e.personId)?.name ?? "Removed person") : e.positionId ? (positions.find((p) => p.id === e.positionId)?.title ?? "Closed position") : (e.newPosition ?? "");
  const update = (next: Entry[]) => setEntries(next);

  return (
    <ActionForm action={saveRolesAction} submit="Save people" saved="Saved." version={JSON.stringify(entries)} note={<Link href={newPersonHref} className="link">Someone missing? Add a person</Link>}>
      <input type="hidden" name="appId" value={appId} />
      <input type="hidden" name="entries" value={JSON.stringify(entries)} />
      <div className="flex flex-col divide-y divide-line">
        {roles.map((r) => {
          const mine = entries.filter((e) => e.role === r.key);
          return (
            <div key={r.key} className="grid grid-cols-[180px_1fr] gap-4 py-3 first:pt-0">
              <div className="pt-1.5 text-[13.5px] font-medium text-ink-2">{r.label}</div>
              <div className="flex flex-col gap-2">
                {mine.map((e) => {
                  const open = !e.personId;
                  return (
                    <div key={`${e.personId ?? e.positionId ?? e.newPosition}`} className="flex items-center gap-3 rounded-[9px] border border-line bg-panel-2 px-3 py-1.5 text-[13.5px]">
                      <span className={open ? "text-watch" : "text-ink"}>{open ? `Open position: ${name(e)}` : name(e)}</span>
                      <label className="ml-auto flex items-center gap-1.5 text-[12.5px] text-mute">
                        <input
                          type="radio"
                          name={`primary-${r.key}`}
                          checked={e.isPrimary}
                          onChange={() => update(entries.map((x) => (x.role === r.key ? { ...x, isPrimary: x === e } : x)))}
                          className="accent-[var(--color-accent)]"
                        />
                        Main contact
                      </label>
                      <button type="button" aria-label={`Remove ${name(e)} from ${r.label}`} onClick={() => update(entries.filter((x) => x !== e))} className="rounded px-1.5 text-faint hover:bg-raise hover:text-critical">
                        ×
                      </button>
                    </div>
                  );
                })}
                <Adder
                  label={r.label}
                  people={people.filter((p) => !mine.some((e) => e.personId === p.id))}
                  positions={positions.filter((p) => !mine.some((e) => e.positionId === p.id))}
                  onAdd={(e) => update([...entries, { ...e, role: r.key, isPrimary: mine.length === 0 }])}
                />
              </div>
            </div>
          );
        })}
      </div>
    </ActionForm>
  );
}

function Adder({ label, people, positions, onAdd }: { label: string; people: Person[]; positions: Position[]; onAdd: (e: Omit<Entry, "role" | "isPrimary">) => void }) {
  const [typing, setTyping] = useState(false);
  const [title, setTitle] = useState("");
  if (typing)
    return (
      <div className="flex gap-2">
        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (title.trim()) onAdd({ personId: null, positionId: null, newPosition: title.trim() });
              setTyping(false);
              setTitle("");
            }
          }}
          maxLength={120}
          placeholder="Title of the open position"
          aria-label={`Title of a new open position for ${label}`}
          className={`${INPUT} py-1.5 text-[13.5px]`}
        />
        <button
          type="button"
          className="btn"
          disabled={!title.trim()}
          onClick={() => {
            onAdd({ personId: null, positionId: null, newPosition: title.trim() });
            setTyping(false);
            setTitle("");
          }}
        >
          Add
        </button>
        <button type="button" className="btn" onClick={() => setTyping(false)}>
          Cancel
        </button>
      </div>
    );
  return (
    <select
      value=""
      aria-label={`Add to ${label}`}
      onChange={(e) => {
        const v = e.target.value;
        if (v === "new") setTyping(true);
        else if (v.startsWith("person:")) onAdd({ personId: v.slice(7), positionId: null });
        else if (v.startsWith("position:")) onAdd({ personId: null, positionId: v.slice(9) });
      }}
      className={`${INPUT} max-w-[340px] cursor-pointer py-1.5 text-[13.5px] text-mute`}
    >
      <option value="">+ Add…</option>
      {people.length > 0 && (
        <optgroup label="People">
          {people.map((p) => (
            <option key={p.id} value={`person:${p.id}`}>
              {p.name}
              {p.hint ? ` · ${p.hint}` : ""}
            </option>
          ))}
        </optgroup>
      )}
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
