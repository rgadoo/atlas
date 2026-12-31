"use client";

import { ActionForm } from "@/components/form-kit";
import { OpenedWith } from "@/components/fresh";
import { Check, Field, INPUT } from "@/components/fields";
import { NOT_APPLICABLE, type FieldType } from "@/lib/facts/values";
import { saveFactsAction } from "../../admin/fields/actions";

export type FactInput = { key: string; label: string; help: string; type: FieldType; options: string[]; value: string };

/** One box per added field, grouped under their headings. */
export function FactsForm({ appId, groups, back }: { appId: string; back: string; groups: { name: string; fields: FactInput[] }[] }) {
  return (
    <ActionForm action={saveFactsAction} submit="Save" back={back}>
      <input type="hidden" name="appId" value={appId} />
      <OpenedWith value={JSON.stringify(Object.fromEntries(groups.flatMap((g) => g.fields.map((f) => [f.key, f.value]))))} />
      <div className="flex flex-col gap-6">
        {groups.map((g) => (
          <fieldset key={g.name}>
            <legend className="mb-3 text-[14px] font-semibold">{g.name}</legend>
            <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 gap-y-4">
              {g.fields.map((f) => (
                <div key={f.key} className={f.type === "long_text" ? "sm:col-span-2" : ""}>
                  <Field label={f.label}>
                    <FactBox name={`x.${f.key}`} f={f} />
                  </Field>
                  {f.help && <p className="mt-1 text-[12.5px] text-faint">{f.help}</p>}
                </div>
              ))}
            </div>
          </fieldset>
        ))}
        <Check name="confirm" label="I checked all of these today" hint="Moves the date on answers that didn't change, so people know they are still right." />
      </div>
    </ActionForm>
  );
}

/** The right box for an added field's type. */
export function FactBox({ name, label, f }: { name: string; label?: string; f: Pick<FactInput, "type" | "options" | "value"> }) {
  if (f.type === "choice" || f.type === "yes_no")
    return (
      <select name={name} aria-label={label} defaultValue={f.value} className={INPUT}>
        <option value="">Not known</option>
        {(f.type === "yes_no" ? ["Yes", "No"] : f.options).map((o) => <option key={o} value={o}>{o}</option>)}
        <option value={NOT_APPLICABLE}>{NOT_APPLICABLE}</option>
      </select>
    );
  if (f.type === "long_text") return <textarea name={name} aria-label={label} rows={3} maxLength={5000} defaultValue={f.value} className={`${INPUT} resize-y leading-relaxed`} />;
  // Numbers and dates stay text boxes when the stored answer is "Doesn't apply", which those boxes can't show.
  const plain = f.value === NOT_APPLICABLE;
  return <input name={name} aria-label={label} type={!plain && f.type === "date" ? "date" : "text"} inputMode={f.type === "number" ? "decimal" : undefined} maxLength={f.type === "link" ? 1000 : 300} defaultValue={f.value} autoComplete="off" className={INPUT} />;
}
