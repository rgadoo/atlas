"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin";
import { formObject, uuid } from "@/lib/forms/common";
import { deleteIntegration, saveIntegration } from "@/lib/forms/catalog";
import { backFrom, withNotice } from "@/lib/notice";
import type { FormState } from "@/components/form-kit";
import { done, failed, LOCKED, stays } from "../admin/form-state";

export async function saveIntegrationAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const id = uuid(fd.get("id"));
  const r = await saveIntegration(prisma, id, formObject(fd));
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  if (stays(fd)) return done(s);
  redirect(withNotice(backFrom(fd, `/integrations`), id ? "1" : "added"));
}

export async function deleteIntegrationAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const r = await deleteIntegration(prisma, String(fd.get("id") ?? ""));
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  if (stays(fd)) return done(s);
  redirect(withNotice(backFrom(fd, "/integrations"), "removed"));
}
