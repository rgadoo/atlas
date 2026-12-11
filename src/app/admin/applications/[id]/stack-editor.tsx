"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionForm } from "@/components/form-kit";
import { Field, INPUT } from "@/components/fields";
import { saveStackAction } from "../actions";

type Tech = { id: string; name: string; group: string };

/** Pick what the app runs on, as removable chips, and the one technology it is moving to. */
export function StackEditor({ appId, techs, current, target }: { appId: string; techs: Tech[]; current: string[]; target: string | null }) {
  const [chosen, setChosen] = useState<string[]>(current);
  const [moving, setMoving] = useState(target ?? "");
  const byId = new Map(techs.map((t) => [t.id, t]));
  const groups = [...new Set(techs.map((t) => t.group))];
  const options = (skip: Set<string>) =>
    groups.map((g) => (
      <optgroup key={g} label={g}>
        {techs
          .filter((t) => t.group === g && !skip.has(t.id))
          .map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
      </optgroup>
    ));

  return (
    <ActionForm
      action={saveStackAction}
      submit="Save stack"
      version={JSON.stringify([chosen, moving])}
      note={
        <Link href="/admin/technology/new" className="link">
          Not in the list? Add a technology
        </Link>
      }
    >
      <input type="hidden" name="appId" value={appId} />
      {chosen.map((id) => (
        <input key={id} type="hidden" name="current" value={id} />
      ))}
      <input type="hidden" name="target" value={moving} />
      <div className="flex flex-col gap-4">
        <div>
          <div className="mb-2 text-[13px] font-medium text-ink-2">Runs on today</div>
          <div className="flex flex-wrap items-center gap-2">
            {chosen.map((id) => (
              <span key={id} className="chip py-1 pr-1 text-[13px]">
                {byId.get(id)?.name ?? "Removed"}
                <button type="button" aria-label={`Remove ${byId.get(id)?.name ?? "technology"}`} onClick={() => setChosen(chosen.filter((x) => x !== id))} className="rounded-full px-1.5 text-faint hover:bg-raise hover:text-critical">
                  ×
                </button>
              </span>
            ))}
            {!chosen.length && <span className="text-[13px] text-faint">Nothing yet.</span>}
          </div>
          <select
            value=""
            aria-label="Add a technology"
            onChange={(e) => e.target.value && setChosen([...chosen, e.target.value])}
            className={`${INPUT} mt-3 max-w-[340px] cursor-pointer py-1.5 text-[13.5px] text-mute`}
          >
            <option value="">+ Add a technology…</option>
            {options(new Set(chosen))}
          </select>
        </div>
        <Field label="Moving to" hint="the upgrade or replacement planned, if any" className="max-w-[340px]">
          <select value={moving} onChange={(e) => setMoving(e.target.value)} className={`${INPUT} py-1.5 text-[13.5px]`}>
            <option value="">Nothing planned</option>
            {options(new Set())}
          </select>
        </Field>
      </div>
    </ActionForm>
  );
}
