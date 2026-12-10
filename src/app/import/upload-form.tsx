"use client";

import { useActionState, useState } from "react";
import { uploadImport, type UploadState } from "./actions";

export function UploadForm() {
  const [state, action, pending] = useActionState<UploadState, FormData>(uploadImport, { error: null });
  const [name, setName] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  return (
    <form action={action} className="flex h-full flex-col">
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const input = e.currentTarget.querySelector("input");
          if (input && e.dataTransfer.files.length) {
            input.files = e.dataTransfer.files;
            setName(e.dataTransfer.files[0]!.name);
          }
        }}
        className={`flex min-h-[220px] flex-1 cursor-pointer flex-col items-center justify-center rounded-[14px] border border-dashed p-8 text-center transition-colors ${over ? "border-accent bg-accent-bg" : "border-line-2 hover:border-faint"}`}
      >
        <input
          type="file"
          name="file"
          accept=".xlsx,.xlsm,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => setName(e.target.files?.[0]?.name ?? null)}
        />
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="text-accent-ink" aria-hidden="true">
          <path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div className="mt-3 text-[17px] font-semibold">{name ?? "Drop your inventory here, or click to choose"}</div>
        <p className="mt-1 text-[13.5px] text-mute">{name ? "Ready to read. Nothing is saved until you apply the review." : ".xlsx or .csv, up to 5 MB. Nothing is saved until you apply the review."}</p>
      </label>
      {state.error && (
        <p role="alert" className="mt-3 rounded-[10px] border border-risk-line bg-risk-bg px-3.5 py-2.5 text-[13.5px] text-risk-ink">
          {state.error}
        </p>
      )}
      <div className="mt-4 flex items-center gap-3">
        <button type="submit" disabled={!name || pending} className="btn btn-pri disabled:cursor-not-allowed disabled:opacity-50">
          {pending ? "Reading…" : "Read the file"}
        </button>
        <a href="/import/template.csv" className="btn">Download template</a>
      </div>
    </form>
  );
}
