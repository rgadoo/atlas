import { Fresh } from "@/components/fresh";
import Link from "next/link";
import type { ComponentProps } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { isAdmin, requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { DOC_KIND_LABEL } from "@/lib/documents";
import { appHref, fullDate } from "@/lib/format";
import { dayValue, uuid } from "@/lib/forms/common";
import { ConfirmButton } from "@/components/form-kit";
import { Markdown } from "@/components/markdown";
import { FormHeader } from "@/components/form-header";
import { Panel } from "@/components/ui";
import { undoChangeAction } from "../applications/_forms/actions";
import { archiveDocumentAction } from "./actions";
import { DocumentForm } from "./document-form";

/**
 * One document, read or edited. On its own page it sits under Documents; opened from an app (`within`) it stays
 * on that app's Documents tab, under the app's header and tabs.
 */
export async function DocumentView({ id: asked, edit, within }: { id: string; edit: boolean; within?: { code: string } }) {
  await connection();
  const id = uuid(asked);
  const doc = id ? await prisma.document.findUnique({ where: { id }, include: { application: { select: { code: true, name: true, archivedAt: true } } } }) : null;
  if (!doc) notFound();
  // Moved to another app meanwhile: its own page always works.
  if (within && doc.application?.code !== within.code) redirect(`/documents/${doc.id}`);
  const list = within ? appHref(within.code) : "/documents";
  const here = within ? appHref(within.code, `/notes/${doc.id}`) : `${list}/${doc.id}`;
  const editing = edit;
  if (editing) await requireAdmin(`${here}?edit=1`);
  const admin = await isAdmin();
  const folder = doc.sourceFile?.includes("/") ? doc.sourceFile.split("/")[0] : null;
  const [versions, linked, apps] = await Promise.all([
    doc.sourceFile ? prisma.document.findMany({ where: { sourceFile: doc.sourceFile, NOT: { id: doc.id } }, select: { id: true, describesOn: true, archivedAt: true }, orderBy: { createdAt: "desc" } }) : [],
    // Files uploaded from the same folder (or, like this one, without a folder), so links between them open here.
    doc.sourceFile ? prisma.document.findMany({ where: { archivedAt: null, sourceFile: folder ? { startsWith: `${folder}/` } : { not: null }, ...(folder ? {} : { NOT: { sourceFile: { contains: "/" } } }) }, select: { id: true, sourceFile: true } }) : [],
    editing ? prisma.application.findMany({ where: { OR: [{ archivedAt: null }, { id: doc.applicationId ?? undefined }] }, select: { id: true, code: true, name: true }, orderBy: { name: "asc" } }) : [],
  ]);
  // The last edit still standing, so a mistake can be taken back from the page that shows it.
  const lastEdit = admin && !editing ? await prisma.changeSet.findFirst({ where: { status: "applied", source: "screen", undo: { path: ["things"], array_contains: [{ kind: "document", id: doc.id }] } }, orderBy: { appliedAt: "desc" }, select: { id: true, appliedAt: true } }) : null;
  const files = Object.fromEntries(linked.map((l) => [l.sourceFile!, l.id]));
  const current = versions.find((x) => !x.archivedAt);
  const older = versions.filter((x) => x.archivedAt);
  // The title is the page's heading, so the same heading isn't repeated at the top of the text.
  const lines = doc.body.split("\n");
  const body = /^#\s+/.test(lines[0]!) && lines[0]!.replace(/^#\s+/, "").replace(/[*_`#]/g, "").trim() === doc.title ? lines.slice(1).join("\n") : doc.body;
  const Top = within ? InAppHeader : FormHeader;
  return (
    <div>
      <Top
        in={{ href: list, label: within ? "Overview" : "Documents" }}
        title={editing ? `Edit ${doc.title}` : doc.title}
        sub={
          <>
            {within ? null : doc.application && !doc.application.archivedAt ? <Link className="link" href={appHref(doc.application.code)}>{doc.application.name}</Link> : (doc.application?.name ?? "Whole portfolio")}
            {`${within ? "" : ". "}${DOC_KIND_LABEL[doc.kind]}${doc.author ? ` by ${doc.author}` : ""}, true as of ${fullDate(doc.describesOn)}.`}
          </>
        }
        right={admin && !editing && (
          <span className="flex items-start gap-3">
            {lastEdit && <ConfirmButton action={undoChangeAction} fields={{ id: lastEdit.id }} label="Undo the last edit" confirm={`Put this document back to how it was before the edit on ${fullDate(lastEdit.appliedAt!)}?`} />}
            <Link href={`${here}?edit=1`} scroll={false} className="btn">Edit</Link>
          </span>
        )}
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
          <Fresh><DocumentForm back={here} apps={apps} today={dayValue(doc.describesOn)} doc={{ ...doc, describesOn: dayValue(doc.describesOn) }} /></Fresh>
          {!doc.archivedAt && (
            <div className="mt-6 border-t border-line pt-5">
              <ConfirmButton action={archiveDocumentAction} fields={{ id: doc.id, back: list }} label="Remove from the lists" confirm={`Remove “${doc.title}” from every list? It is kept and can be brought back.`} />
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

/** The app's name is already the page's heading, so here the document's title is one step smaller. */
function InAppHeader({ in: back, title, sub, right }: ComponentProps<typeof FormHeader>) {
  return (
    <div className="mb-5 flex flex-wrap items-end gap-x-6 gap-y-3">
      <div className="min-w-0 flex-[1_1_320px]">
        <Link href={back.href} scroll={false} className="text-[13px] text-mute hover:text-ink">← {back.label}</Link>
        <h2 className="mt-1.5 text-[22px] leading-tight font-semibold tracking-tight">{title}</h2>
        {sub && <p className="mt-1 text-[14px] text-mute">{sub}</p>}
      </div>
      {right}
    </div>
  );
}
