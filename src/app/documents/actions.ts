"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/form-kit";
import { isAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { formObject, uuid } from "@/lib/forms/common";
import { archiveDocument, saveDocument, saveFiles } from "@/lib/forms/documents";
import { withNotice } from "@/lib/notice";
import { failed, LOCKED } from "../admin/form-state";

export async function saveDocumentAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const r = await saveDocument(prisma, uuid(fd.get("id")), formObject(fd));
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  redirect(withNotice(`/documents/${r.id}`, uuid(fd.get("id")) ? "1" : "added"));
}

export async function saveFilesAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const r = await saveFiles(prisma, fd.get("files"), formObject(fd));
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  redirect(`/documents?added=${r.added}&replaced=${r.replaced}&same=${r.same}`);
}

export async function archiveDocumentAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const archive = fd.get("archive") !== "no";
  const r = await archiveDocument(prisma, fd.get("id"), archive);
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  redirect(archive ? withNotice("/documents", "removed") : withNotice(`/documents/${uuid(fd.get("id"))}`, "restored"));
}
