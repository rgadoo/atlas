"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin";
import { appHref } from "@/lib/format";
import { UndoError, undoRun } from "@/lib/import/undo";
import { attempt, clashMessage, formObject, uuid } from "@/lib/forms/common";
import { archiveApp, parseRoles, parseStack, saveApp, saveRoles, saveStack } from "@/lib/forms/apps";
import { backFrom, withNotice } from "@/lib/notice";
import { saveValue } from "@/lib/forms/one-value";
import { removeNote, saveCheck, saveNote, saveReview } from "@/lib/forms/review";
import type { FormState } from "@/components/form-kit";
import { done, failed, LOCKED, stays } from "../../admin/form-state";

/** Details: adds an app or saves one, then opens its page (whose address follows its code). */
export async function saveAppAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const id = uuid(fd.get("id"));
  const r = await saveApp(prisma, id, formObject(fd));
  if (r.error !== undefined) return failed(s, r.error);
  if (r.changed) revalidatePath("/", "layout");
  // A new code is a new address, so the page has to move even when the form was open on it.
  if (stays(fd) && !r.moved) return done(s);
  redirect(withNotice(appHref(r.code), !id ? "added" : r.changed ? "1" : "same"));
}

/** Takes an app out of use, or brings it back. */
export async function archiveAppAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const archive = fd.get("archive") !== "no";
  const r = await archiveApp(prisma, fd.get("id"), archive);
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  redirect(archive ? withNotice("/applications", "archived") : withNotice(appHref(r.code), "restored"));
}

export async function saveRolesAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const entries = await attempt(async () => ({ list: parseRoles(fd.get("entries")) }));
  if (entries.error !== undefined) return failed(s, entries.error);
  const r = await saveRoles(prisma, String(fd.get("appId") ?? ""), entries.list, fd.get("was"), fd.get("only"));
  if (r.error !== undefined) return failed(s, r.error);
  if (r.changed) revalidatePath("/", "layout");
  if (stays(fd)) return done(s);
  redirect(withNotice(backFrom(fd, "/applications"), r.changed ? "1" : "same"));
}

export async function saveStackAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const added = await attempt(async () => ({ list: parseStack(fd.get("added")) }));
  if (added.error !== undefined) return failed(s, added.error);
  const r = await saveStack(prisma, String(fd.get("appId") ?? ""), fd.getAll("current"), fd.get("target"), added.list, fd.get("was"));
  if (r.error !== undefined) return failed(s, r.error);
  if (r.changed) revalidatePath("/", "layout");
  if (stays(fd)) return done(s);
  redirect(withNotice(backFrom(fd, "/applications"), r.changed ? "1" : "same"));
}

/** One value, changed where the app's page shows it. */
export async function saveValueAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const was = fd.get("was");
  const r = await saveValue(prisma, fd.get("appId"), String(fd.get("key") ?? ""), { value: String(fd.get("value") ?? ""), was: typeof was === "string" ? was : undefined, confirm: fd.has("confirm") });
  if (r.error !== undefined) return failed(s, r.error);
  if (r.changed) revalidatePath("/", "layout");
  if (r.moved) redirect(withNotice(appHref(r.code)));
  return done(s);
}

/** The review, a checklist line and short notes: same shape, so one way to finish. */
async function finish(s: FormState, save: () => Promise<{ error?: string }>): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const r = await save();
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  return done(s);
}
export async function saveReviewAction(s: FormState, fd: FormData): Promise<FormState> {
  return finish(s, () => saveReview(prisma, fd.get("appId"), formObject(fd)));
}
export async function saveCheckAction(s: FormState, fd: FormData): Promise<FormState> {
  return finish(s, () => saveCheck(prisma, fd.get("appId"), formObject(fd)));
}
export async function saveNoteAction(s: FormState, fd: FormData): Promise<FormState> {
  return finish(s, () => saveNote(prisma, fd.get("appId"), formObject(fd)));
}
export async function removeNoteAction(s: FormState, fd: FormData): Promise<FormState> {
  return finish(s, () => removeNote(prisma, fd.get("appId"), fd.get("id")));
}

/** Puts back what one save changed (Documents & history, Field history). */
export async function undoChangeAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const id = uuid(fd.get("id"));
  if (!id) return failed(s, "This change no longer exists.");
  try {
    const { kept } = await undoRun(prisma, id);
    revalidatePath("/", "layout");
    if (kept.length) return failed(s, `Left as it is, because it was changed again later: ${kept.join("; ")}.`);
  } catch (e) {
    const said = e instanceof UndoError ? e.message : clashMessage(e);
    if (said) return failed(s, said);
    throw e;
  }
  return done(s);
}
