"use client";

import Link from "next/link";
import { startTransition, useActionState, useState, type ReactNode } from "react";

/** What every admin save action returns. `n` counts saves, so the same message can show again. */
export type FormState = { error: string | null; saved: boolean; n: number };
export type FormAction = (state: FormState, formData: FormData) => Promise<FormState>;
export const START: FormState = { error: null, saved: false, n: 0 };

/**
 * A form that saves through a server action without clearing what was typed, so a failed save keeps
 * the boxes as they were. "Saved" shows until the form is touched again. `version` lets editors whose
 * changes aren't typing (adding a chip) hide the message too.
 */
export function ActionForm({
  action,
  submit,
  saved = "Saved.",
  children,
  className = "",
  bar = "inline",
  version,
  note,
  submitClass = "btn btn-pri",
  back,
  cancel = back,
  disabled = false,
}: {
  action: FormAction;
  submit: string;
  saved?: string;
  children: ReactNode;
  className?: string;
  bar?: "inline" | "sticky";
  version?: string;
  note?: ReactNode;
  submitClass?: string;
  /** The page this form was opened from: Cancel goes there, and so does the action after saving. */
  back?: string;
  /** Where Cancel goes when that isn't where saving goes. */
  cancel?: string;
  disabled?: boolean;
}) {
  const [state, dispatch, pending] = useActionState(action, START);
  const [touchedAt, setTouchedAt] = useState(-1);
  const [sentVersion, setSentVersion] = useState(version);
  const showSaved = state.saved && !state.error && touchedAt !== state.n && sentVersion === version;
  return (
    <form
      className={className}
      onInput={() => setTouchedAt(state.n)}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setSentVersion(version);
        setTouchedAt(-1);
        startTransition(() => dispatch(fd));
      }}
    >
      {back && <input type="hidden" name="back" value={back} />}
      {children}
      <div className={bar === "sticky" ? "sticky bottom-0 z-10 mt-5 flex items-center gap-4 border-t border-line bg-bg py-4" : "mt-5 flex flex-wrap items-center gap-4"}>
        <button disabled={pending || disabled} className={`${submitClass} disabled:opacity-60`}>
          {pending ? "Saving…" : submit}
        </button>
        {cancel && (
          <Link href={cancel} className="btn">
            Cancel
          </Link>
        )}
        {state.error && (
          <p role="alert" className="text-[13px] text-critical">
            {state.error}
          </p>
        )}
        {showSaved && (
          <p role="status" className="text-[13px] text-active">
            {saved}
          </p>
        )}
        {note && <div className="ml-auto text-[13px] text-faint">{note}</div>}
      </div>
    </form>
  );
}

/** A small one-button form that asks first: removing, closing, filling. */
export function ConfirmButton({ action, fields, label, confirm, className = "btn" }: { action: FormAction; fields: Record<string, string>; label: string; confirm?: string; className?: string }) {
  const [state, dispatch, pending] = useActionState(action, START);
  return (
    <form
      className="inline-flex flex-col items-start gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const fd = new FormData(e.currentTarget);
        startTransition(() => dispatch(fd));
      }}
    >
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <button disabled={pending} className={`${className} disabled:opacity-60`}>
        {pending ? "Working…" : label}
      </button>
      {state.error && (
        <p role="alert" className="max-w-[360px] text-[12.5px] text-critical">
          {state.error}
        </p>
      )}
    </form>
  );
}
