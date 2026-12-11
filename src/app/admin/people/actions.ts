"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin";
import { formObject, uuid } from "@/lib/forms/common";
import { closePosition, deletePerson, fillPosition, renamePosition, savePerson } from "@/lib/forms/catalog";
import type { FormState } from "@/components/form-kit";
import { done, failed, LOCKED } from "../form-state";

/** Only paths inside the admin area are followed after adding someone. */
const backTo = (v: FormDataEntryValue | null) => (typeof v === "string" && /^\/admin\/[\w/-]*$/.test(v) ? v : null);

export async function savePersonAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const id = uuid(fd.get("id"));
  const r = await savePerson(prisma, id, formObject(fd));
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  if (!id) redirect(backTo(fd.get("back")) ?? `/admin/people/${r.id}?added=1`);
  return done(s);
}

export async function deletePersonAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const r = await deletePerson(prisma, String(fd.get("id") ?? ""));
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  redirect("/admin/people");
}

export async function renamePositionAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const r = await renamePosition(prisma, String(fd.get("id") ?? ""), formObject(fd));
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  return done(s);
}

export async function fillPositionAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const r = await fillPosition(prisma, String(fd.get("id") ?? ""), fd.get("personId"));
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  return done(s);
}

export async function closePositionAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const r = await closePosition(prisma, String(fd.get("id") ?? ""));
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  return done(s);
}
