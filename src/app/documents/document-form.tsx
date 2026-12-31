"use client";

import { ActionForm } from "@/components/form-kit";
import { Check, Field, INPUT } from "@/components/fields";
import { DOC_KIND_LABEL, DOC_KINDS } from "@/lib/documents";
import { saveDocumentAction } from "./actions";

export type AppChoice = { id: string; code: string; name: string };
type Doc = { id: string; title: string; body: string; kind: string; status: string; author: string; describesOn: string; applicationId: string | null };

export function DocumentForm({ apps, today, appId, doc, back, only }: { apps: AppChoice[]; today: string; appId?: string; doc?: Doc; back: string; /** Written on this app's own page, so there is nothing to pick. */ only?: string }) {
  return (
    <ActionForm action={saveDocumentAction} submit={doc ? "Save" : "Add document"} back={back}>
      {doc && <input type="hidden" name="id" value={doc.id} />}
      <div className="grid grid-cols-1 gap-x-5 sm:grid-cols-2 gap-y-4">
        {only ? <input type="hidden" name="applicationId" value={only} /> : <Field label="What is it about?">
          <select name="applicationId" defaultValue={doc ? (doc.applicationId ?? "") : (appId ?? "")} className={INPUT}>
            <option value="">The whole portfolio</option>
            {apps.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>}
        <Field label="Kind">
          <select name="kind" defaultValue={doc?.kind ?? "note"} className={INPUT}>
            {DOC_KINDS.map((k) => (
              <option key={k} value={k}>
                {DOC_KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Title" hint="blank uses the first line" className="sm:col-span-2">
          <input name="title" maxLength={200} defaultValue={doc?.title} autoComplete="off" className={INPUT} />
        </Field>
        <Field label="Text" hint="Markdown works: # heading, - list, | table |" className="sm:col-span-2">
          <textarea name="body" required rows={doc ? 24 : 12} defaultValue={doc?.body} className={`${INPUT} resize-y leading-relaxed`} />
        </Field>
        <Field label="True as of">
          <input name="describesOn" type="date" defaultValue={doc?.describesOn ?? today} className={INPUT} />
        </Field>
        <Field label="Written by" hint="optional">
          <input name="author" maxLength={80} defaultValue={doc?.author} autoComplete="off" className={INPUT} />
        </Field>
        <div className="sm:col-span-2">
          <Check name="confirmed" label="Confirmed with the team" hint="Leave this off for anything that is still a guess. It shows as a draft." defaultChecked={doc?.status === "confirmed"} />
        </div>
      </div>
    </ActionForm>
  );
}
