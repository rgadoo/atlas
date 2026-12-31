"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin";
import { formObject, uuid } from "@/lib/forms/common";
import { deleteTechnology, saveTechnology } from "@/lib/forms/catalog";
import { backFrom, withNotice } from "@/lib/notice";
import type { FormState } from "@/components/form-kit";
import { done, failed, LOCKED, stays } from "../admin/form-state";

export async function saveTechnologyAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const id = uuid(fd.get("id"));
  const r = await saveTechnology(prisma, id, formObject(fd));
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  if (stays(fd)) return done(s);
  redirect(withNotice(backFrom(fd, `/technology/${r.id}`), id ? "1" : "added"));
}

export async function deleteTechnologyAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const r = await deleteTechnology(prisma, String(fd.get("id") ?? ""));
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  redirect(withNotice("/technology", "removed"));
}
