"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin";
import { formObject, uuid } from "@/lib/forms/common";
import { deleteArea, saveArea } from "@/lib/forms/catalog";
import type { FormState } from "@/components/form-kit";
import { done, failed, LOCKED } from "../form-state";

export async function saveAreaAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const id = uuid(fd.get("id"));
  const r = await saveArea(prisma, id, formObject(fd));
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  if (!id) redirect("/admin/areas?added=1");
  return done(s);
}

export async function deleteAreaAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const r = await deleteArea(prisma, String(fd.get("id") ?? ""));
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  redirect("/admin/areas");
}
