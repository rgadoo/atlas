"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useState, type ReactNode } from "react";
import { useInPlace } from "./in-place";

/** What every admin save action returns. `n` counts saves, so the same message can show again. */
export type FormState = { error: string | null; saved: boolean; n: number };
export type FormAction = (state: FormState, formData: FormData) => Promise<FormState>;
export const START: FormState = { error: null, saved: false, n: 0 };

/**
 * A form that saves through a server action without clearing what was typed, so a failed save keeps
 * the boxes as they were. "Saved" shows until the form is touched again. `version` lets editors whose
 * changes aren't typing (adding a chip) hide the message too.
 *
 * Opened inside the page that shows what it changes (components/in-place), it asks the action to stay there
 * (`stay`), and closes itself after saving.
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
  also,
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
  /** A second way to save: a button that also sends `name`. */
  also?: { name: string; label: string };
}) {
  const [state, dispatch, pending] = useActionState(action, START);
  const here = useInPlace();
  useEffect(() => {
    if (state.saved && !state.error) here?.close(true);
  }, [state, here]);
  const [touchedAt, setTouchedAt] = useState(-1);
  const [sentVersion, setSentVersion] = useState(version);
  const showSaved = state.saved && !state.error && touchedAt !== state.n && sentVersion === version;
  // Said on the form itself, for LeaveGuard. A failed save still holds what was typed.
  const unsaved = !pending && (touchedAt === state.n || sentVersion !== version || !!state.error);
  return (
    <form
      className={className}
      data-unsaved={unsaved ? "" : undefined}
      onInput={() => setTouchedAt(state.n)}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        setSentVersion(version);
        setTouchedAt(-1);
        startTransition(() => dispatch(fd));
      }}
    >
      {back && !here && <input type="hidden" name="back" value={back} />}
      {here && <input type="hidden" name="stay" value="1" />}
      {children}
      <div className={bar === "sticky" ? "sticky bottom-0 z-10 mt-5 flex items-center gap-4 border-t border-line bg-bg py-4" : `flex flex-wrap items-center ${here ? "mt-3 gap-2" : "mt-5 gap-4"}`}>
        <button disabled={pending || disabled} className={`${submitClass} disabled:opacity-60`}>
          {pending ? "Saving…" : submit}
        </button>
        {also && (
          <button name={also.name} value="on" disabled={pending || disabled} className="btn disabled:opacity-60">
            {also.label}
          </button>
        )}
        {here && (
          <button type="button" className="btn" onClick={() => here.close()}>
            Cancel
          </button>
        )}
        {cancel && !here && (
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
  const here = useInPlace();
  useEffect(() => {
    if (state.saved && !state.error) here?.close();
  }, [state, here]);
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
      {here && <input type="hidden" name="stay" value="1" />}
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
