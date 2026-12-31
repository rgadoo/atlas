"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/form-kit";
import { isAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { appHref } from "@/lib/format";
import { formObject, uuid } from "@/lib/forms/common";
import { archiveDocument, saveDocument, saveFiles } from "@/lib/forms/documents";
import { backFrom, withNotice } from "@/lib/notice";
import { done, failed, LOCKED, stays } from "../admin/form-state";

export async function saveDocumentAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const r = await saveDocument(prisma, uuid(fd.get("id")), formObject(fd));
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  if (stays(fd)) return done(s);
  const known = uuid(fd.get("id"));
  // A document about one app opens inside that app.
  const about = known ? null : await prisma.document.findUnique({ where: { id: r.id }, select: { application: { select: { code: true } } } });
  if (about?.application) redirect(withNotice(appHref(about.application.code, `/notes/${r.id}`), "added"));
  redirect(known ? withNotice(backFrom(fd, `/documents/${r.id}`)) : withNotice(`/documents/${r.id}`, "added"));
}

export async function saveFilesAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const r = await saveFiles(prisma, fd.get("files"), formObject(fd));
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  if (stays(fd)) return done(s);
  const back = backFrom(fd, "");
  if (back.startsWith("/applications/")) redirect(withNotice(back, "added"));
  redirect(`/documents?added=${r.added}&replaced=${r.replaced}&same=${r.same}`);
}

export async function archiveDocumentAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const archive = fd.get("archive") !== "no";
  const r = await archiveDocument(prisma, fd.get("id"), archive);
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  redirect(archive ? withNotice(backFrom(fd, "/documents"), "removed") : withNotice(`/documents/${uuid(fd.get("id"))}`, "restored"));
}
