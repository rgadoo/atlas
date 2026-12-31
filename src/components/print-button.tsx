"use client";

/** Paper, or a PDF from the browser's print window. */
export function PrintButton() {
  return (
    <button type="button" className="btn print:hidden" onClick={() => window.print()}>
      Print or PDF
    </button>
  );
}
