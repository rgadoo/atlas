import Link from "next/link";
import { isAdmin } from "@/lib/admin";
import { DOC_KIND_LABEL, type DocKind } from "@/lib/documents";
import { fullDate } from "@/lib/format";
import { Panel } from "./ui";

type Doc = { id: string; title: string; kind: DocKind; status: string; describesOn: Date; author: string };

/** An app's documents and notes, newest first, with a way to add one while editing. */
export async function DocumentList({ docs, code, max = 100, moreHref }: { docs: Doc[]; code: string; max?: number; moreHref?: string }) {
  const admin = await isAdmin();
  return (
    <Panel title="Documents and notes" action={admin && <Link className="link" href={`/documents/new?app=${encodeURIComponent(code)}`}>Add</Link>}>
      {docs.length === 0 ? (
        <p className="text-[13.5px] text-faint">Nothing written down yet. Meeting notes and written evaluations go here.</p>
      ) : (
        <ul className="-mt-1">
          {docs.slice(0, max).map((d) => (
            <li key={d.id} className="flex items-center gap-3 border-b border-line py-2.5 last:border-0">
              <span className="min-w-0 flex-1">
                <Link href={`/documents/${d.id}`} className="block text-[14px] font-medium hover:text-accent-ink">{d.title}</Link>
                <span className="text-[13px] text-faint">{`${DOC_KIND_LABEL[d.kind]}${d.author ? ` by ${d.author}` : ""}, ${fullDate(d.describesOn)}`}</span>
              </span>
              {d.status === "draft" && <span className="chip chip-warn">Draft</span>}
            </li>
          ))}
        </ul>
      )}
      {docs.length > max && moreHref && <Link href={moreHref} className="link mt-2 inline-block text-[13px]">All {docs.length}</Link>}
    </Panel>
  );
}
