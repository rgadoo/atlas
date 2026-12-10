"use client";

import { useEffect, useState } from "react";

/**
 * The Apply button. Apply uses the saved columns and answers, so while a review form
 * (marked data-review) has changes that weren't saved, it stays disabled and says why.
 */
export function ApplyButton({ label, disabled }: { label: string; disabled: boolean }) {
  const [unsaved, setUnsaved] = useState(false);

  useEffect(() => {
    const inReview = (t: EventTarget | null) => t instanceof Element && t.closest("form[data-review]") !== null;
    const onChange = (e: Event) => inReview(e.target) && setUnsaved(true);
    const onSubmit = (e: Event) => inReview(e.target) && setUnsaved(false);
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
