"use client";

import { useActionState, useEffect, useState } from "react";
import type { LinkValues } from "@/lib/links";
import { saveLinks, type LinksState } from "./actions";

/** "Edit links": a small form under the Code & tools card. Closes after a save; Cancel discards what was typed. */
export function LinksForm({ appId, values }: { appId: string; values: LinkValues }) {
  const [open, setOpen] = useState(false);
  // Each opening gets a fresh form, so a failed attempt and its error don't come back after Cancel.
  const [round, setRound] = useState(0);
  return (
    <details
      className="group mt-3"
      open={open}
      onToggle={(e) => {
        const now = e.currentTarget.open;
        setOpen(now);
        if (!now) setRound((r) => r + 1);
      }}
    >
      <summary className="link cursor-pointer list-none text-[13px] [&::-webkit-details-marker]:hidden">
        <span className="group-open:hidden">Edit links</span>
        <span className="hidden group-open:inline">Cancel</span>
      </summary>
      <LinksFields key={round} appId={appId} values={values} onSaved={() => setOpen(false)} />
    </details>
  );
}

function LinksFields({ appId, values, onSaved }: { appId: string; values: LinkValues; onSaved: () => void }) {
  const [state, action, pending] = useActionState<LinksState, FormData>(saveLinks, { error: null, saved: false });
  useEffect(() => {
    if (state.saved) onSaved();
  }, [state, onSaved]);
  // React clears a form after each submit; refill it with what was typed when the save failed.
  const v = state.values ?? values;
  const field = "w-full rounded-[9px] border border-line-2 bg-[#0f1216] px-3 py-2 font-mono text-[13px] outline-none placeholder:font-sans placeholder:text-faint focus:border-faint";
  return (
    <form key={JSON.stringify(v)} action={action} className="mt-3 flex flex-col gap-3">
      <input type="hidden" name="appId" value={appId} />
      <label className="flex flex-col gap-1.5 text-[12.5px] text-mute">
        GitHub repository
        <input name="repository" defaultValue={v.repository} placeholder="org/repo or a github.com link" className={field} autoComplete="off" />
      </label>
      <label className="flex flex-col gap-1.5 text-[12.5px] text-mute">
        Build pipeline (Jenkins job)
        <input name="pipeline" defaultValue={v.pipeline} placeholder="folder/job-name" className={field} autoComplete="off" />
      </label>
      <label className="flex flex-col gap-1.5 text-[12.5px] text-mute">
        Security scan (Veracode profile)
        <input name="security" defaultValue={v.security} placeholder="Profile name" className={field} autoComplete="off" />
      </label>
      <p className="text-[12px] text-faint">Leave a box empty to unlink it.</p>
      {state.error && <p role="alert" className="text-[13px] text-critical">{state.error}</p>}
      <button type="submit" disabled={pending} className="btn btn-pri self-start disabled:opacity-60">
        {pending ? "Saving…" : "Save links"}
      </button>
    </form>
  );
}
