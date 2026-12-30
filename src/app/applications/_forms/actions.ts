"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin";
import { appHref } from "@/lib/format";
import { attempt, formObject, uuid } from "@/lib/forms/common";
import { archiveApp, parseRoles, parseStack, saveApp, saveRoles, saveStack } from "@/lib/forms/apps";
import { backFrom, withNotice } from "@/lib/notice";
import type { FormState } from "@/components/form-kit";
import { failed, LOCKED } from "../../admin/form-state";

/** Details: adds an app or saves one, then opens its page (whose address follows its code). */
export async function saveAppAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const id = uuid(fd.get("id"));
  const r = await saveApp(prisma, id, formObject(fd));
  if (r.error !== undefined) return failed(s, r.error);
  if (r.changed) revalidatePath("/", "layout");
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
  const r = await saveRoles(prisma, String(fd.get("appId") ?? ""), entries.list, fd.get("was"));
  if (r.error !== undefined) return failed(s, r.error);
  if (r.changed) revalidatePath("/", "layout");
  redirect(withNotice(backFrom(fd, "/applications"), r.changed ? "1" : "same"));
}

export async function saveStackAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const added = await attempt(async () => ({ list: parseStack(fd.get("added")) }));
  if (added.error !== undefined) return failed(s, added.error);
  const r = await saveStack(prisma, String(fd.get("appId") ?? ""), fd.getAll("current"), fd.get("target"), added.list, fd.get("was"));
  if (r.error !== undefined) return failed(s, r.error);
  if (r.changed) revalidatePath("/", "layout");
  redirect(withNotice(backFrom(fd, "/applications"), r.changed ? "1" : "same"));
}
