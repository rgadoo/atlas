"use client";

import { useActionState, useEffect, useRef } from "react";
import { saveLinks, type LinksState } from "./actions";

/** "Edit links": a small form under the Code & tools card. Closes itself after a save. */
export function LinksForm({ appId, repository, pipeline, security }: { appId: string; repository: string; pipeline: string; security: string }) {
  const [state, action, pending] = useActionState<LinksState, FormData>(saveLinks, { error: null, saved: false });
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (state.saved && box.current) box.current.open = false;
  }, [state]);
  // React clears a form after each submit; refill it with what was typed when the save failed.
  const v = state.values ?? { repository, pipeline, security };
  const field = "w-full rounded-[9px] border border-line-2 bg-[#0f1216] px-3 py-2 font-mono text-[13px] outline-none placeholder:font-sans placeholder:text-faint focus:border-faint";
  return (
    <details ref={box} className="group mt-3">
      <summary className="link cursor-pointer list-none text-[13px] [&::-webkit-details-marker]:hidden">
        <span className="group-open:hidden">Edit links</span>
        <span className="hidden group-open:inline">Cancel</span>
      </summary>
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
    </details>
  );
}
