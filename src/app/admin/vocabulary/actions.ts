"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/form-kit";
import { isAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { TERM_KEYS, vocabToStore } from "@/lib/vocab";
import { done, failed, LOCKED } from "../form-state";

/** Saves the words that differ from the defaults; a blank box goes back to the default. */
export async function saveVocab(s: FormState, formData: FormData): Promise<FormState> {
  if (!(await isAdmin())) return failed(s, LOCKED);
  const result = vocabToStore(Object.fromEntries(TERM_KEYS.map((k) => [k, formData.get(k)])));
  if ("error" in result) return failed(s, result.error);
  await prisma.setting.upsert({ where: { key: "vocabulary" }, update: { value: result.value }, create: { key: "vocabulary", value: result.value } });
  // The words appear on every page.
  revalidatePath("/", "layout");
  return done(s);
}
