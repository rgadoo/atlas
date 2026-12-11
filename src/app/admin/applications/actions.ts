"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin";
import { FormError, formObject, uuid } from "@/lib/forms/common";
import { parseRoles, saveApp, saveRoles, saveStack } from "@/lib/forms/apps";
import type { FormState } from "@/components/form-kit";
import { done, failed, LOCKED } from "../form-state";

/** Details: adds an app (then opens its edit page) or saves one. */
export async function saveAppAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const id = uuid(fd.get("id"));
  const r = await saveApp(prisma, id, formObject(fd));
  if (r.error !== undefined) return failed(s, r.error);
  if (r.changed) revalidatePath("/", "layout");
  if (!id) redirect(`/admin/applications/${r.id}?added=1`);
  return done(s);
}

export async function saveRolesAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  let r;
  try {
    r = await saveRoles(prisma, String(fd.get("appId") ?? ""), parseRoles(fd.get("entries")));
  } catch (e) {
    if (e instanceof FormError) return failed(s, e.message);
    throw e;
  }
  if (r.error !== undefined) return failed(s, r.error);
  if (r.changed) revalidatePath("/", "layout");
  return done(s);
}

export async function saveStackAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const r = await saveStack(prisma, String(fd.get("appId") ?? ""), fd.getAll("current"), fd.get("target"));
  if (r.error !== undefined) return failed(s, r.error);
  if (r.changed) revalidatePath("/", "layout");
  return done(s);
}
