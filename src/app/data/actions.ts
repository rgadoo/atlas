"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/form-kit";
import { isAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { parseAnswers, saveAnswers } from "@/lib/forms/answers";
import { attempt, formObject, uuid } from "@/lib/forms/common";
import { deleteFeed, saveFeed } from "@/lib/forms/feeds";
import { backFrom, withNotice } from "@/lib/notice";
import { failed, LOCKED } from "../admin/form-state";

export async function saveFeedAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const id = uuid(fd.get("id"));
  const r = await saveFeed(prisma, id, formObject(fd));
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  redirect(withNotice(id ? backFrom(fd, "/data") : `/data/sources/${r.id}`, id ? "1" : "added"));
}

export async function deleteFeedAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const r = await deleteFeed(prisma, fd.get("id"));
  if (r.error !== undefined) return failed(s, r.error);
  revalidatePath("/", "layout");
  redirect(withNotice("/data", "removed"));
}

export async function saveAnswersAction(s: FormState, fd: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const read = await attempt(async () => ({ list: parseAnswers(fd.get("answers")) }));
  if (read.error !== undefined) return failed(s, read.error);
  const r = await saveAnswers(prisma, String(fd.get("field") ?? ""), read.list, fd.get("from"));
  if (r.error !== undefined) return failed(s, r.error);
  if (r.changed) revalidatePath("/", "layout");
  redirect(withNotice(backFrom(fd, "/data/type"), r.changed ? "1" : "same"));
}
