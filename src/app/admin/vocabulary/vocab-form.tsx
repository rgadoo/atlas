"use client";

import { useActionState } from "react";
import { TERM_GROUPS, MAX_TERM, type Vocab } from "@/lib/vocab";
import { saveVocab, type VocabState } from "./actions";

/** One box per word, showing the default as a placeholder. Blank = the default. */
export function VocabForm({ current }: { current: Partial<Vocab> }) {
  const [state, action, pending] = useActionState<VocabState, FormData>(saveVocab, { error: null, saved: false });
  return (
    <form action={action} className="flex flex-col gap-5">
      {TERM_GROUPS.map((g) => (
        <section key={g.title} className="panel p-5">
          <h2 className="mb-4 text-[17px] font-semibold">{g.title}</h2>
          <div className="grid grid-cols-2 gap-x-6 gap-y-4">
            {g.terms.map((t) => (
              <label key={t.key} className="flex flex-col gap-1.5">
                <span className="flex items-baseline gap-2 text-[13px]">
                  <span className="font-medium text-ink-2">{t.label}</span>
                  {"hint" in t && <span className="text-faint">{t.hint}</span>}
                </span>
                <input
                  name={t.key}
                  defaultValue={current[t.key] ?? ""}
                  placeholder={t.default}
                  maxLength={MAX_TERM}
                  autoComplete="off"
                  className="w-full rounded-[9px] border border-line-2 bg-well px-3 py-2 text-[14px] outline-none placeholder:text-faint focus:border-faint"
                />
              </label>
            ))}
          </div>
        </section>
      ))}
      <div className="sticky bottom-0 flex items-center gap-4 border-t border-line bg-bg/95 py-4">
        <button disabled={pending} className="btn btn-pri disabled:opacity-60">
          {pending ? "Saving…" : "Save vocabulary"}
        </button>
        {state.error && (
          <p role="alert" className="text-[13px] text-critical">
            {state.error}
          </p>
        )}
        {state.saved && !state.error && (
          <p role="status" className="text-[13px] text-active">
            Saved. Every page now uses these words.
          </p>
        )}
        <p className="ml-auto text-[13px] text-faint">Leave a box empty to use the word shown in grey.</p>
      </div>
    </form>
  );
}
