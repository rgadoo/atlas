"use client";

import { startTransition, useActionState, useState, type ReactNode } from "react";
import { applyPeopleSheet } from "../actions";

type Question = { raw: string; maybe: { id: string; name: string }[]; answer: string | null };

/** Asks who the unclear names are, and saves everything with one button. */
export function ApplyPeople({ id, people, questions, children }: { id: string; people: number; questions: Question[]; children: ReactNode }) {
  const [state, action, pending] = useActionState(applyPeopleSheet, { error: null, saved: false, n: 0 });
  const [said, setSaid] = useState<Record<number, string>>(Object.fromEntries(questions.flatMap((q, i) => (q.answer ? [[i, q.answer]] : []))));
  const open = questions.filter((_, i) => !said[i]).length;
  const nothing = !people && !Object.values(said).some((x) => x !== "skip");
  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      startTransition(() => action(fd));
    }}>
      <input type="hidden" name="id" value={id} />
      {questions.length > 0 && (
        <section className="panel mb-5 p-5">
          <h2 className="text-[17px] font-semibold">Is this the same person?</h2>
          <ul className="mt-2 divide-y divide-line">
            {questions.map((q, i) => (
              <li key={q.raw} className="py-3">
                <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[14.5px]">
                  <legend className="float-left mr-5 w-[200px] font-medium">{q.raw}</legend>
                  {[...q.maybe.map((m) => [`same:${m.id}`, `Yes, ${m.name}`]), ["skip", "No, leave them out"]].map(([value, label]) => (
                    <label key={value} className="flex cursor-pointer items-center gap-2">
                      <input type="radio" name={`who_${i}`} value={value} checked={said[i] === value} onChange={() => setSaid((s) => ({ ...s, [i]: value! }))} />
                      {label}
                    </label>
                  ))}
                </fieldset>
              </li>
            ))}
          </ul>
        </section>
      )}
      {children}
      {state.error && <p role="alert" className="mb-3 text-[14px] text-critical">{state.error}</p>}
      <button disabled={pending || open > 0 || nothing} className="btn btn-pri disabled:cursor-not-allowed disabled:opacity-40">
        {pending ? "Saving…" : open ? `Answer ${open} above first` : nothing ? "Nothing new in this file" : "Save to Atlas"}
      </button>
    </form>
  );
}
