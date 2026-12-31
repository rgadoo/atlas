"use client";

import { useState } from "react";
import { ActionForm } from "@/components/form-kit";
import { Field, INPUT } from "@/components/fields";
import { DOC_KIND_LABEL, DOC_KINDS, docTitle, matchDocument, MAX_DOC_CHARS, MAX_DOC_FILES } from "@/lib/documents";
import { plural } from "@/lib/format";
import { saveFilesAction } from "../actions";
import type { AppChoice } from "../document-form";

type Item = { path: string; title: string; body: string; applicationId: string; how: string | null };
/** The server accepts 6 MB per save; this leaves room for the form around the text. */
const MAX_BYTES = 5_000_000;

/** Reads Markdown files in the browser, works out which app each is about, and lets you correct it before saving. */
export function UploadFiles({ apps, today, about = "", back }: { apps: AppChoice[]; today: string; /** The app this was opened from: a file that names no other is about it. */ about?: string; back: string }) {
  const [items, setItems] = useState<Item[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [skipped, setSkipped] = useState(0);
  const [empty, setEmpty] = useState<string[]>([]);
  const read = async (list: FileList | null) => {
    const all = [...(list ?? [])];
    if (!all.length) return;
    const files = all.filter((f) => /\.(md|markdown|txt)$/i.test(f.name) && !/(^|\/)(node_modules|\.git)\//.test(f.webkitRelativePath));
    setSkipped(all.length - files.length);
    setItems([]);
    if (!files.length) return setProblem("None of these are Markdown or text files.");
    if (files.length > MAX_DOC_FILES) return setProblem(`That is ${files.length} files. Add up to ${MAX_DOC_FILES} at a time.`);
    if (files.reduce((n, f) => n + f.size, 0) > MAX_BYTES) return setProblem("These files are over 5 MB together. Add them in smaller batches.");
    const long = files.find((f) => f.size > MAX_DOC_CHARS);
    if (long) return setProblem(`${long.name} is too long for one document. Split it into parts.`);
    setProblem(null);
    const texts = await Promise.all(files.map(async (f) => ({ f, body: await f.text() })));
    setEmpty(texts.filter((t) => !t.body.trim()).map((t) => t.f.name));
    setItems(
      await Promise.all(
        texts.filter((t) => t.body.trim()).map(async ({ f, body }) => {
          const path = f.webkitRelativePath || f.name;
          const hit = matchDocument(path, body, apps);
          return { path, body, title: docTitle(path, body), applicationId: hit?.app.id ?? about, how: hit?.how ?? null };
        }),
      ),
    );
  };
  const matched = items.filter((i) => i.applicationId).length;
  const picker = "field block w-full text-[13.5px] file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-raise file:px-3 file:py-1.5 file:text-ink";
  return (
    <div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Field label="Markdown files">
          <input type="file" multiple accept=".md,.markdown,.txt" onChange={(e) => void read(e.target.files)} className={picker} />
        </Field>
        <Field label="Or a whole folder">
          <input type="file" {...{ webkitdirectory: "" }} onChange={(e) => void read(e.target.files)} className={picker} />
        </Field>
      </div>
      {problem && <p role="alert" className="mt-3 text-[14px] text-critical">{problem}</p>}
      {empty.length > 0 && <p role="status" className="mt-3 text-[14px] text-watch">Left out because there is nothing in {empty.length === 1 ? "it" : "them"}: {empty.join(", ")}.</p>}
      {!items.length && !problem && !empty.length && (
        <p className="mt-4 text-[14px] leading-relaxed text-mute">
          Atlas matches each file to an app by its file name, title or folder. You check the matches before anything is saved. Adding the same files again later replaces the old copies and keeps them as earlier versions.
        </p>
      )}
      {items.length > 0 && (
        <ActionForm action={saveFilesAction} submit={`Save ${plural(items.length, "document")}`}>
          {back.startsWith("/applications/") && <input type="hidden" name="back" value={back} />}
          <input type="hidden" name="files" value={JSON.stringify(items.map(({ path, title, body, applicationId }) => ({ path, title, body, applicationId })))} />
          <p role="status" className="mt-5 mb-3 text-[14px]">
            <b className="font-semibold">{matched}</b> of {plural(items.length, "file")} matched to an app. The rest are kept as documents about the whole portfolio.
            {skipped > 0 && ` ${plural(skipped, "other file")} skipped.`}
          </p>
          <div className="max-h-[420px] overflow-y-auto rounded-[10px] border border-line">
            {items.map((it, i) => (
              <div key={it.path} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-line px-3 py-2.5 last:border-0">
                <div className="min-w-0 flex-[1_1_220px]">
                  <div className="text-[14px] font-medium">{it.title}</div>
                  <div className="text-[12.5px] break-all text-faint">{it.path}</div>
                </div>
                <select
                  value={it.applicationId}
                  aria-label={`${it.path} is about`}
                  className={`field w-[210px] ${it.applicationId ? "" : "border-warn-line"}`}
                  onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, applicationId: e.target.value } : x)))}
                >
                  <option value="">The whole portfolio</option>
                  {apps.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Kind">
              <select name="kind" defaultValue="evaluation" className={INPUT}>
                {DOC_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {DOC_KIND_LABEL[k]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="True as of">
              <input name="describesOn" type="date" defaultValue={today} className={INPUT} />
            </Field>
            <Field label="Written by">
              <input name="author" maxLength={80} autoComplete="off" className={INPUT} />
            </Field>
          </div>
          <p className="mt-3 text-[13px] text-mute">Saved as drafts until someone marks them confirmed.</p>
        </ActionForm>
      )}
    </div>
  );
}
