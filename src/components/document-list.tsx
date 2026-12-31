import Link from "next/link";
import type { ReactNode } from "react";
import { DOC_KIND_LABEL, type DocKind } from "@/lib/documents";
import { appHref, fullDate, plural } from "@/lib/format";
import { NOTE_LABEL } from "@/lib/forms/review";
import { Panel } from "./ui";

type Doc = { id: string; title: string; kind: DocKind; status: string; describesOn: Date; author: string };

/** An app's documents, newest first. They open inside the app. `add` is where a new one can be written. */
export function DocumentList({ docs, notes = [], code, max = 100, moreHref, add }: { docs: Doc[]; /** Short notes, where they have no list of their own on the page. */ notes?: { id: string; kind: string; body: string; createdAt: Date }[]; code: string; max?: number; moreHref?: string; add?: ReactNode }) {
  const row = (d: Doc) => (
    <li key={d.id} className="flex items-center gap-3 border-b border-line py-2.5 last:border-0">
      <span className="min-w-0 flex-1">
        <Link href={appHref(code, `/notes/${d.id}`)} scroll={false} className="block text-[14px] font-medium hover:text-accent-ink">{d.title}</Link>
        <span className="text-[13px] text-faint">{`${DOC_KIND_LABEL[d.kind]}${d.author ? ` by ${d.author}` : ""}, ${fullDate(d.describesOn)}`}</span>
      </span>
      {d.status === "draft" && <span className="chip chip-warn">Draft</span>}
    </li>
  );
  return (
    <Panel title="Documents and notes">
      {docs.length === 0 && notes.length > 0 ? null : docs.length === 0 ? (
        <p className="text-[13.5px] text-faint">Nothing written down yet. Meeting notes and written evaluations go here.</p>
      ) : (
        <ul className="-mt-1">
          {docs.slice(0, max).map(row)}
        </ul>
      )}
      {docs.length > max && (
        <details className="mt-2">
          <summary className="link cursor-pointer text-[13.5px]">{plural(docs.length - max, "older document")}</summary>
          <ul>{docs.slice(max).map(row)}</ul>
        </details>
      )}
      {notes.length > 0 && (
        <ul className={docs.length ? "" : "-mt-1"}>
          {notes.slice(0, 3).map((n) => (
            <li key={n.id} className="border-b border-line py-2.5 last:border-0">
              <p className="line-clamp-2 text-[14px]">{n.body}</p>
              <span className="text-[13px] text-faint">{`${NOTE_LABEL[n.kind as keyof typeof NOTE_LABEL] ?? "Note"}, ${fullDate(n.createdAt)}`}</span>
            </li>
          ))}
        </ul>
      )}
      {notes.length > 3 && moreHref && <Link href={moreHref} className="link mt-2 inline-block text-[13px]">All {notes.length} short notes</Link>}
      {add}
    </Panel>
  );
}
