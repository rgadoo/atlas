"use client";

import { useActionState } from "react";
import { unlock, type UnlockState } from "./actions";

export function UnlockForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<UnlockState, FormData>(unlock, { error: null });
  return (
    <form action={action} className="mt-6 flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <label htmlFor="admin-key" className="lbl">
        Editing key
      </label>
      <input
        id="admin-key"
        name="key"
        type="password"
        autoComplete="off"
        autoFocus
        required
        maxLength={500}
        aria-invalid={state.error ? true : undefined}
        aria-describedby={state.error ? "admin-key-error" : undefined}
        className="w-full rounded-[10px] border border-line-2 bg-well px-3.5 py-2.5 font-mono text-[14px] outline-none placeholder:font-sans placeholder:text-faint focus:border-faint"
        placeholder="Paste the key"
      />
      {state.error && (
        <p id="admin-key-error" role="alert" className="text-[13px] text-critical">
          {state.error}
        </p>
      )}
      <button disabled={pending} className="btn btn-pri mt-1 justify-center py-2.5 disabled:opacity-60">
        {pending ? "Checking…" : "Turn on editing"}
      </button>
    </form>
  );
}
