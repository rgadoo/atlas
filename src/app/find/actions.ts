"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/form-kit";
import { isAdmin } from "@/lib/admin";
import { getFacts } from "@/lib/data";
import { prisma } from "@/lib/db";
import { formObject, uuid } from "@/lib/forms/common";
import { saveView } from "@/lib/forms/facts";
import { backFrom, withNotice } from "@/lib/notice";
import { failed, LOCKED } from "../admin/form-state";

export async function saveViewAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const { fields } = await getFacts();
  const r = await saveView(prisma, uuid(fd.get("id")), formObject(fd), fields);
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  redirect(withNotice(backFrom(fd, "/find"), "1"));
}

export async function deleteViewAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const id = uuid(fd.get("id"));
  if (id) await prisma.savedView.deleteMany({ where: { id } });
  revalidatePath("/", "layout");
  redirect("/find");
}
