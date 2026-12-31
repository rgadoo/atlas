"use client";

import Link from "next/link";
import { ActionForm } from "@/components/form-kit";
import { OpenedWith } from "@/components/fresh";
import { INPUT } from "@/components/fields";
import { FactBox, type FactInput } from "./facts-form";
import { saveValueAction } from "./actions";

export type ValueInput = {
  appId: string;
  /** The value's key, as saveValue knows it. */
  field: string;
  label: string;
  value: string;
  hint?: string;
  max?: number;
  long?: boolean;
  mono?: boolean;
  placeholder?: string;
  choices?: { value: string; label: string }[];
  /** An added field: its own kind of box, and "Still right today" for an answer that didn't change. */
  fact?: { id: string; type: FactInput["type"]; options: string[]; back: string };
};

/** One value with its own Save and Cancel, opened where the page shows it. */
export function ValueForm({ appId, field, label, value, hint, max = 400, long, mono, placeholder, choices, fact }: ValueInput) {
  const box = { name: "value", "aria-label": label, className: `${INPUT} ${mono ? "font-mono" : ""}`, defaultValue: value };
  return (
    <ActionForm action={saveValueAction} submit="Save" also={fact && value ? { name: "confirm", label: "Still right today" } : undefined}>
      <input type="hidden" name="appId" value={appId} />
      <input type="hidden" name="key" value={field} />
      <OpenedWith value={value} />
      {fact ? (
        <FactBox name="value" label={label} f={{ type: fact.type, options: fact.options, value }} />
      ) : choices ? (
        <select {...box}>
          {choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      ) : long ? (
        <textarea {...box} rows={5} maxLength={max} placeholder={placeholder} className={`${INPUT} resize-y leading-relaxed`} />
      ) : (
        <input {...box} type="text" maxLength={max} placeholder={placeholder} autoComplete="off" />
      )}
      {hint && <p className="mt-1.5 text-[12.5px] text-faint">{hint}</p>}
      {fact?.type === "choice" && (
        <p className="mt-1.5 text-[12.5px] text-faint">
          Not on the list? <Link className="link" href={`/admin/fields/${fact.id}?back=${encodeURIComponent(fact.back)}`}>Change the answers to pick from</Link>
        </p>
      )}
    </ActionForm>
  );
}
