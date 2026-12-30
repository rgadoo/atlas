import { Fresh } from "@/components/fresh";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { isAdmin, requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { DOC_KIND_LABEL } from "@/lib/documents";
import { appHref, firstParam, fullDate } from "@/lib/format";
import { dayValue, uuid } from "@/lib/forms/common";
import { ConfirmButton } from "@/components/form-kit";
import { Markdown } from "@/components/markdown";
import { FormHeader } from "@/components/form-header";
import { Panel } from "@/components/ui";
import { archiveDocumentAction } from "../actions";
import { DocumentForm } from "../document-form";

/** One document. ?edit=1 opens its form (needs editing). */
export default async function DocumentPage({ params, searchParams }: PageProps<"/documents/[id]">) {
  await connection();
  const id = uuid((await params).id);
  const doc = id ? await prisma.document.findUnique({ where: { id }, include: { application: { select: { code: true, name: true, archivedAt: true } } } }) : null;
  if (!doc) notFound();
  const editing = firstParam((await searchParams).edit) === "1";
  if (editing) await requireAdmin(`/documents/${doc.id}?edit=1`);
  const admin = await isAdmin();
  const folder = doc.sourceFile?.includes("/") ? doc.sourceFile.split("/")[0] : null;
  const [versions, linked, apps] = await Promise.all([
    doc.sourceFile ? prisma.document.findMany({ where: { sourceFile: doc.sourceFile, NOT: { id: doc.id } }, select: { id: true, describesOn: true, archivedAt: true }, orderBy: { createdAt: "desc" } }) : [],
    // Files uploaded from the same folder (or, like this one, without a folder), so links between them open here.
    doc.sourceFile ? prisma.document.findMany({ where: { archivedAt: null, sourceFile: folder ? { startsWith: `${folder}/` } : { not: null }, ...(folder ? {} : { NOT: { sourceFile: { contains: "/" } } }) }, select: { id: true, sourceFile: true } }) : [],
    editing ? prisma.application.findMany({ where: { OR: [{ archivedAt: null }, { id: doc.applicationId ?? undefined }] }, select: { id: true, code: true, name: true }, orderBy: { name: "asc" } }) : [],
  ]);
  const files = Object.fromEntries(linked.map((l) => [l.sourceFile!, l.id]));
  const current = versions.find((x) => !x.archivedAt);
  const older = versions.filter((x) => x.archivedAt);
  // The title is the page's heading, so the same heading isn't repeated at the top of the text.
  const lines = doc.body.split("\n");
  const body = /^#\s+/.test(lines[0]!) && lines[0]!.replace(/^#\s+/, "").replace(/[*_`#]/g, "").trim() === doc.title ? lines.slice(1).join("\n") : doc.body;
  return (
    <div className="max-w-[1100px]">
      <FormHeader
        in={{ href: "/documents", label: "Documents" }}
        title={editing ? `Edit ${doc.title}` : doc.title}
        sub={
          <>
            {doc.application && !doc.application.archivedAt ? <Link className="link" href={appHref(doc.application.code)}>{doc.application.name}</Link> : (doc.application?.name ?? "Whole portfolio")}
            {`. ${DOC_KIND_LABEL[doc.kind]}${doc.author ? ` by ${doc.author}` : ""}, true as of ${fullDate(doc.describesOn)}.`}
          </>
        }
        right={admin && !editing && <Link href={`/documents/${doc.id}?edit=1`} className="btn">Edit</Link>}
      />
      {doc.archivedAt ? (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-[10px] border border-warn-line bg-warn-bg px-4 py-3 text-[14px] text-warn-ink">
          {current ? <>This is an earlier version. <Link className="link" href={`/documents/${current.id}`}>Open the current one</Link></> : "This document was removed from the lists."}
          {admin && !current && <ConfirmButton action={archiveDocumentAction} fields={{ id: doc.id, archive: "no" }} label="Bring it back" />}
        </div>
      ) : (
        doc.status === "draft" && <p className="mb-5 rounded-[10px] border border-warn-line bg-warn-bg px-4 py-3 text-[14px] text-warn-ink">Draft: not yet confirmed with the team, so check before relying on it.</p>
      )}
      {editing ? (
        <Panel>
          <Fresh><DocumentForm back={`/documents/${doc.id}`} apps={apps} today={dayValue(doc.describesOn)} doc={{ ...doc, describesOn: dayValue(doc.describesOn) }} /></Fresh>
          {!doc.archivedAt && (
            <div className="mt-6 border-t border-line pt-5">
              <ConfirmButton action={archiveDocumentAction} fields={{ id: doc.id }} label="Remove from the lists" confirm={`Remove “${doc.title}” from every list? It is kept and can be brought back.`} />
            </div>
          )}
        </Panel>
      ) : (
        <article className="panel p-7 [&_.prose-atlas]:max-w-[78ch]">
          <Markdown from={doc.sourceFile ?? ""} files={files}>{body}</Markdown>
        </article>
      )}
      {older.length > 0 && (
        <p className="mt-4 text-[13.5px] text-mute">
          Earlier versions:{" "}
          {older.map((x, i) => (
            <span key={x.id}>{i > 0 && ", "}<Link className="link" href={`/documents/${x.id}`}>{fullDate(x.describesOn)}</Link></span>
          ))}
        </p>
      )}
    </div>
  );
}
