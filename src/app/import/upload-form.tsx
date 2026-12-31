"use client";

import { startTransition, useActionState, useState } from "react";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from "@/lib/import/limits";
import { uploadImport, type UploadState } from "./actions";

export function UploadForm({ sources, chosen }: { sources: { id: string; name: string }[]; chosen: string }) {
  const [state, action, pending] = useActionState<UploadState, FormData>(uploadImport, { error: null });
  const [name, setName] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [rows, setRows] = useState("");
  const [tooBig, setTooBig] = useState(false);
  const problem = tooBig ? `That is over ${MAX_UPLOAD_MB} MB. Remove sheets, pictures or columns Atlas doesn't need, or split it.` : state.error;
  const ready = pasting ? !!rows.trim() : !!name;

  return (
    <form
      onSubmit={(e) => {
        // Sent by hand so a problem with the file doesn't clear what was chosen or pasted.
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const file = fd.get("file");
        const size = file instanceof File ? file.size : new Blob([rows]).size;
        const big = size > MAX_UPLOAD_BYTES;
        setTooBig(big);
        if (big) return;
        startTransition(() => action(fd));
      }}
      className="flex flex-col"
    >
      <div role="group" aria-label="How to bring it in" className="mb-4 flex gap-1 self-start rounded-[10px] bg-raise p-1 text-[14px]">
        {([[false, "Upload a file"], [true, "Paste rows"]] as const).map(([on, label]) => (
          <button key={label} type="button" aria-pressed={pasting === on} onClick={() => {
              if (on !== pasting) setName(null);
              setPasting(on);
            }} className={`cursor-pointer rounded-[8px] px-3.5 py-1.5 ${pasting === on ? "bg-panel font-medium text-ink shadow-sm" : "text-mute hover:text-ink"}`}>
            {label}
          </button>
        ))}
      </div>
      {pasting ? (
        <label className="flex flex-col gap-2 text-[14px]">
          <span className="text-mute">Copy the cells in Excel, including the row of column names, and paste them here.</span>
          <textarea name="pasted" value={rows} onChange={(e) => setRows(e.target.value)} rows={10} wrap="off" spellCheck={false} placeholder={"App name\tManager\tVendor access\nExpense Desk\tSam Ortiz\tNo"} className="w-full rounded-[12px] border border-line-2 bg-well p-3.5 font-mono text-[13px] outline-none placeholder:text-faint focus:border-faint" />
        </label>
      ) : (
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
        className={`flex min-h-[200px] cursor-pointer flex-col items-center justify-center rounded-[14px] border border-dashed p-8 text-center transition-colors ${over ? "border-accent bg-accent-bg" : "border-line-2 hover:border-faint"}`}
      >
        <input
          type="file"
          name="file"
          accept=".xlsx,.xlsm,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => {
            setName(e.target.files?.[0]?.name ?? null);
            setTooBig(false);
          }}
        />
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="text-accent-ink" aria-hidden="true">
          <path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div className="mt-3 text-[17px] font-semibold">{name ?? "Drop your spreadsheet here, or click to choose"}</div>
        <p className="mt-1 text-[13.5px] text-mute">{name ? problem ? "Choose another file, or fix this one and choose it again." : "Ready to read. You check every change before it’s saved." : ".xlsx or .csv, up to 5 MB. You check every change before it’s saved."}</p>
      </label>
      )}
      {sources.length > 0 && (
        <label className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[14px]">
          <span className="text-ink-2">Is it a newer copy of one you gave before?</span>
          <select name="source" defaultValue={chosen} className="field max-w-full py-1.5 text-[14px]">
            <option value="">Decide by its file name</option>
            <option value="new">No, it’s a new one</option>
            {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
      )}
      {problem && (
        <p role="alert" className="mt-3 rounded-[10px] border border-risk-line bg-risk-bg px-3.5 py-2.5 text-[13.5px] text-risk-ink">
          {problem}
        </p>
      )}
      <div className="mt-4 flex items-center gap-3">
        <button type="submit" disabled={!ready || pending} className="btn btn-pri disabled:cursor-not-allowed disabled:opacity-50">
          {pending ? "Reading…" : "Next: check it"}
        </button>
        <a href="/import/template.csv" className="btn">Download template</a>
      </div>
    </form>
  );
}
