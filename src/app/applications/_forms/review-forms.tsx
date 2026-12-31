"use client";

import { ActionForm, ConfirmButton } from "@/components/form-kit";
import { OpenedWith } from "@/components/fresh";
import { Field, INPUT } from "@/components/fields";
import { removeNoteAction, saveCheckAction, saveNoteAction, saveReviewAction } from "./actions";

type Choice = { value: string; label: string };
const Options = ({ of }: { of: Choice[] }) => of.map((c) => <option key={c.value} value={c.value}>{c.label}</option>);

/** When somebody last looked at the app properly, and what they concluded. */
export function ReviewForm({ appId, was, today, decisions, now }: { appId: string; was: string; today: string; decisions: Choice[]; now: { assessedOn: string; knowledgeScore: string; timeDecision: string; assessedBy: string; summary: string } | null }) {
  return (
    <ActionForm action={saveReviewAction} submit="Save">
      <input type="hidden" name="appId" value={appId} />
      <OpenedWith value={was} />
      <div className="flex flex-col gap-3">
        <Field label="Date" hint="a new date keeps the earlier review on record">
          <input name="assessedOn" type="date" required max={today} defaultValue={now?.assessedOn ?? today} className={INPUT} />
        </Field>
        <Field label="How well it is understood" hint="0 is not at all, 100 is fully. Counts in the health score">
          <input name="knowledgeScore" type="number" min={0} max={100} required defaultValue={now?.knowledgeScore} className={INPUT} />
        </Field>
        <Field label="Direction">
          <select name="timeDecision" defaultValue={now?.timeDecision ?? ""} className={INPUT}>
            <option value="">Not decided</option>
            <Options of={decisions} />
          </select>
        </Field>
        <Field label="Reviewed by" hint="optional">
          <input name="assessedBy" maxLength={80} defaultValue={now?.assessedBy} autoComplete="off" className={INPUT} />
        </Field>
        <Field label="Summary" hint="optional">
          <textarea name="summary" rows={3} maxLength={2000} defaultValue={now?.summary} className={`${INPUT} resize-y leading-relaxed`} />
        </Field>
      </div>
    </ActionForm>
  );
}

/** One line of the readiness checklist. */
export function CheckForm({ appId, item, label, states, status, note }: { appId: string; item: string; label: string; states: Choice[]; status: string; note: string }) {
  return (
    <ActionForm action={saveCheckAction} submit="Save">
      <input type="hidden" name="appId" value={appId} />
      <input type="hidden" name="item" value={item} />
      <div className="mb-2 text-[14px] font-medium">{label}</div>
      <div className="flex flex-col gap-2">
        <select name="status" aria-label={label} defaultValue={status} className={INPUT}><Options of={states} /></select>
        <input name="note" maxLength={60} defaultValue={note} placeholder="A few words, e.g. last done in March" aria-label={`Note on ${label}`} autoComplete="off" className={INPUT} />
      </div>
    </ActionForm>
  );
}

export function NoteForm({ appId, kinds, note }: { appId: string; kinds: Choice[]; note?: { id: string; kind: string; body: string } }) {
  return (
    <>
      <ActionForm action={saveNoteAction} submit={note ? "Save" : "Add note"}>
        <input type="hidden" name="appId" value={appId} />
        {note && <input type="hidden" name="id" value={note.id} />}
        {note && <OpenedWith value={`${note.kind}|${note.body}`} />}
        <div className="flex flex-col gap-2">
          <textarea name="body" required rows={3} maxLength={2000} defaultValue={note?.body} aria-label="Note" className={`${INPUT} resize-y leading-relaxed`} />
          <select name="kind" aria-label="Kind of note" defaultValue={note?.kind ?? "interview"} className={INPUT}><Options of={kinds} /></select>
        </div>
      </ActionForm>
      {note && <div className="mt-3 border-t border-line pt-3"><ConfirmButton action={removeNoteAction} fields={{ appId, id: note.id }} label="Remove this note" confirm="Remove this note? This can't be undone." /></div>}
    </>
  );
}
