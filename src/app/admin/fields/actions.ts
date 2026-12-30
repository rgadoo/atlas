"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { backFrom, withNotice } from "@/lib/notice";
import type { FormState } from "@/components/form-kit";
import { isAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { formObject, uuid } from "@/lib/forms/common";
import { archiveField, combineAnswers, saveFacts, saveField } from "@/lib/forms/facts";
import { failed, LOCKED } from "../form-state";

export async function saveFieldAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const id = uuid(fd.get("id"));
  const r = await saveField(prisma, id, formObject(fd));
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  redirect(withNotice(backFrom(fd, "/admin/fields"), id ? "1" : "added"));
}

export async function archiveFieldAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const r = await archiveField(prisma, fd.get("id"), fd.get("archive") !== "no");
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  redirect(withNotice("/admin/fields", fd.get("archive") !== "no" ? "archived" : "restored"));
}

export async function combineAnswersAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const r = await combineAnswers(prisma, fd.get("id"), formObject(fd));
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  redirect(withNotice(`/admin/fields/${uuid(fd.get("id"))}`, "1"));
}

/** The "More facts" part of an app. */
export async function saveFactsAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const r = await saveFacts(prisma, fd.get("appId"), formObject(fd));
  if (r.error !== undefined) return failed(s, r.error);
  if (r.changed) revalidatePath("/", "layout");
  redirect(withNotice(backFrom(fd, "/applications"), r.changed ? "1" : "same"));
}
