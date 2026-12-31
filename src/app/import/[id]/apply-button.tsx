"use client";

import { useEffect, useState } from "react";
import { DISCARD } from "@/components/in-place";

/**
 * The Apply button. Apply uses the saved columns and answers, so while a review form
 * (marked data-review) has changes that weren't saved, it stays disabled and says why.
 */
export function ApplyButton({ label, disabled }: { label: string; disabled: boolean }) {
  const [dirty, setDirty] = useState<readonly HTMLFormElement[]>([]);
  const unsaved = dirty.length > 0;

  useEffect(() => {
    const review = (t: EventTarget | null) => {
      const form = t instanceof HTMLFormElement ? t : t && "form" in t ? (t.form as HTMLFormElement | null) : null;
      return form?.matches("[data-review]") ? form : null;
    };
    const onChange = (e: Event) => {
      const form = review(e.target);
      if (!form) return;
      // LeaveGuard asks before a link throws these away.
      form.dataset.unsaved = "";
      setDirty((d) => (d.includes(form) ? d : [...d, form]));
    };
    // Only the form that was sent is saved: the other may still hold changes.
    const onSubmit = (e: Event) => {
      const form = review(e.target);
      if (!form) return;
      delete form.dataset.unsaved;
      setDirty((d) => d.filter((x) => x !== form));
    };
    const onDiscard = () => {
      for (const form of document.querySelectorAll<HTMLFormElement>("form[data-review][data-unsaved]")) {
        form.reset();
        delete form.dataset.unsaved;
      }
      setDirty([]);
    };
    window.addEventListener(DISCARD, onDiscard);
    document.addEventListener("change", onChange);
    document.addEventListener("submit", onSubmit);
    return () => {
      window.removeEventListener(DISCARD, onDiscard);
      document.removeEventListener("change", onChange);
      document.removeEventListener("submit", onSubmit);
    };
  }, []);

  return (
    <>
      {unsaved && (
        <button type="button" className="btn btn-pri" onClick={() => dirty[0]!.requestSubmit()}>
          Save your answers
        </button>
      )}
      <button disabled={disabled || unsaved} className="btn btn-pri disabled:cursor-not-allowed disabled:opacity-40">
        {label}
      </button>
    </>
  );
}
