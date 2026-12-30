"use client";

import { useEffect, useState } from "react";

/**
 * The Apply button. Apply uses the saved columns and answers, so while a review form
 * (marked data-review) has changes that weren't saved, it stays disabled and says why.
 */
export function ApplyButton({ label, disabled }: { label: string; disabled: boolean }) {
  const [dirty, setDirty] = useState<readonly Element[]>([]);
  const unsaved = dirty.length > 0;

  useEffect(() => {
    const review = (t: EventTarget | null) => (t instanceof Element ? t.closest("form[data-review]") : null);
    const onChange = (e: Event) => {
      const form = review(e.target);
      if (form) setDirty((d) => (d.includes(form) ? d : [...d, form]));
    };
    // Only the form that was sent is saved: the other may still hold changes.
    const onSubmit = (e: Event) => {
      const form = review(e.target);
      if (form) setDirty((d) => d.filter((x) => x !== form));
    };
    document.addEventListener("change", onChange);
    document.addEventListener("submit", onSubmit);
    return () => {
      document.removeEventListener("change", onChange);
      document.removeEventListener("submit", onSubmit);
    };
  }, []);

  return (
    <>
      {unsaved && <span className="text-[13px] text-watch">Save your changes above first.</span>}
      <button disabled={disabled || unsaved} className="btn btn-pri disabled:cursor-not-allowed disabled:opacity-40">
        {label}
      </button>
    </>
  );
}
