"use client";

import { useState } from "react";
import { ActionForm } from "@/components/form-kit";
import { Field, INPUT } from "@/components/fields";
import { FIELD_TYPES, TYPE_LABEL, type FieldType } from "@/lib/facts/values";
import { saveFieldAction } from "./actions";

type Existing = { id: string; label: string; help: string; groupName: string; type: FieldType; options: string[]; answered: number };

export function FieldForm({ field, headings, back }: { field: Existing | null; headings: string[]; back: string }) {
  const [type, setType] = useState<FieldType>(field?.type ?? "choice");
  return (
    <ActionForm action={saveFieldAction} submit={field ? "Save" : "Add field"} back={back}>
      {field && <input type="hidden" name="id" value={field.id} />}
      <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 gap-y-4">
        <Field label="Name">
          <input name="label" required maxLength={80} defaultValue={field?.label} placeholder="How users sign in" autoComplete="off" className={INPUT} />
        </Field>
        <Field label="Heading" hint="what it is listed under">
          <input name="groupName" list="headings" maxLength={40} defaultValue={field?.groupName} placeholder="Security" autoComplete="off" className={INPUT} />
          <datalist id="headings">{headings.map((h) => <option key={h} value={h} />)}</datalist>
        </Field>
        <Field label="Explanation" hint="optional; helps people answer the same way" className="sm:col-span-2">
          <input name="help" maxLength={300} defaultValue={field?.help} autoComplete="off" className={INPUT} />
        </Field>
        <Field label="Kind of answer" hint={field?.answered ? "fixed, because apps have answers" : undefined}>
          <select name="type" value={type} disabled={!!field?.answered} onChange={(e) => setType(e.target.value as FieldType)} className={INPUT}>
            {FIELD_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
        </Field>
        {type === "choice" && (
          <Field label="Answers to pick from" hint="one per line" className="sm:col-span-2">
            <textarea key={field?.options.join("\n")} name="options" rows={Math.max(5, (field?.options.length ?? 0) + 1)} defaultValue={field?.options.join("\n")} placeholder={"Company sign-in\nIts own password\nNo sign-in"} className={`${INPUT} resize-y leading-relaxed`} />
          </Field>
        )}
      </div>
      <p className="mt-3 text-[13px] text-mute">“Not known” and “Doesn’t apply” are always available, so they don’t need to be on the list.</p>
    </ActionForm>
  );
}
