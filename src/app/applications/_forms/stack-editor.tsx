"use client";

import { useState } from "react";
import { ActionForm } from "@/components/form-kit";
import { OpenedWith } from "@/components/fresh";
import { Field, INPUT } from "@/components/fields";
import { saveStackAction } from "./actions";

type Tech = { id: string; name: string; group: string };
type Added = { ref: string; name: string; category: string };

/** Pick what the app runs on, as removable chips, and the one technology it is moving to. */
export function StackEditor({ appId, techs, categories, current, target, was, back }: { appId: string; techs: Tech[]; categories: { key: string; label: string }[]; current: string[]; target: string | null; was: string; back: string }) {
  const [chosen, setChosen] = useState<string[]>(current);
  const [moving, setMoving] = useState(target ?? "");
  const [added, setAdded] = useState<Added[]>([]);
  const [typing, setTyping] = useState<"current" | "target" | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const all: Tech[] = [...techs, ...added.map((a) => ({ id: a.ref, name: a.name, group: categories.find((c) => c.key === a.category)?.label ?? "" }))];
  const byId = new Map(all.map((t) => [t.id, t]));
  const groups = [...new Set(all.map((t) => t.group))];
  const options = (skip: Set<string>) =>
    groups.map((g) => (
      <optgroup key={g} label={g}>
        {all
          .filter((t) => t.group === g && !skip.has(t.id))
          .map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
      </optgroup>
    ));
  const pick = (where: "current" | "target", id: string) => (where === "target" ? setMoving(id) : setChosen((c) => (c.includes(id) ? c : [...c, id])));
  const addTyped = () => {
    const n = name.trim();
    if (!n || !category || !typing) return;
    const known = all.find((t) => t.name.toLowerCase() === n.toLowerCase());
    const id = known?.id ?? `new:${added.length + 1}`;
    if (!known) setAdded([...added, { ref: id, name: n, category }]);
    pick(typing, id);
    setTyping(null);
    setName("");
    setCategory("");
  };

  // A name typed but not added would be lost, so Save waits for it.
  const half = !!typing && !!name.trim();

  return (
    <ActionForm action={saveStackAction} submit="Save" version={JSON.stringify([chosen, moving, added])} back={back} disabled={half} note={half && "Finish the new technology first: pick its kind and add it to the list, or choose Never mind."}>
      <input type="hidden" name="appId" value={appId} />
      <OpenedWith value={was} />
      <input type="hidden" name="added" value={JSON.stringify(added)} />
      {chosen.map((id) => (
        <input key={id} type="hidden" name="current" value={id} />
      ))}
      <input type="hidden" name="target" value={moving} />
      <div className="flex flex-col gap-5">
        <div>
          <div className="mb-2 text-[13px] font-medium text-ink-2">Runs on today</div>
          <div className="flex flex-wrap items-center gap-2">
            {chosen.map((id) => (
              <span key={id} className="chip py-1 pr-1 text-[13px]">
                {byId.get(id)?.name ?? "Removed"}
                <button type="button" aria-label={`Remove ${byId.get(id)?.name ?? "technology"}`} onClick={() => setChosen(chosen.filter((x) => x !== id))} className="cursor-pointer rounded-full px-1.5 text-faint hover:bg-raise hover:text-critical">
                  ×
                </button>
              </span>
            ))}
            {!chosen.length && <span className="text-[13px] text-faint">Nothing yet.</span>}
          </div>
          <select
            value=""
            aria-label="Add a technology"
            onChange={(e) => (e.target.value === "new" ? setTyping("current") : e.target.value && pick("current", e.target.value))}
            className={`${INPUT} mt-3 max-w-[340px] cursor-pointer py-1.5 text-[13.5px] text-mute`}
          >
            <option value="">+ Add a technology…</option>
            <option value="new">One that isn’t listed…</option>
            {options(new Set(chosen))}
          </select>
        </div>
        <Field label="Moving to" hint="the upgrade or replacement planned, if any" className="max-w-[340px]">
          <select value={moving} onChange={(e) => (e.target.value === "new" ? setTyping("target") : setMoving(e.target.value))} className={`${INPUT} py-1.5 text-[13.5px]`}>
            <option value="">Nothing planned</option>
            <option value="new">One that isn’t listed…</option>
            {options(new Set())}
          </select>
        </Field>
        {typing && (
          <div className="rounded-[10px] border border-line-2 bg-panel-2 p-4">
            <div className="mb-3 text-[13.5px] font-medium">{typing === "target" ? "New technology to move to" : "New technology it runs on"}</div>
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Name and version" className="min-w-[200px] flex-1">
                <input
                  autoFocus
                  value={name}
                  maxLength={120}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addTyped();
                    }
                  }}
                  placeholder="PostgreSQL 17"
                  className={`${INPUT} py-1.5`}
                />
              </Field>
              <Field label="Kind" className="min-w-[160px]">
                <select value={category} onChange={(e) => setCategory(e.target.value)} className={`${INPUT} py-1.5`}>
                  <option value="" disabled>
                    Pick one…
                  </option>
                  {categories.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </Field>
              <button type="button" className="btn" disabled={!name.trim() || !category} onClick={addTyped}>
                Add to the list
              </button>
              <button type="button" className="btn" onClick={() => (setTyping(null), setName(""))}>
                Never mind
              </button>
            </div>
          </div>
        )}
      </div>
    </ActionForm>
  );
}
