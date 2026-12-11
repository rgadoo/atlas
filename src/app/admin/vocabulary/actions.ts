"use server";

import { revalidatePath } from "next/cache";
import { isAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { TERM_KEYS, vocabToStore } from "@/lib/vocab";

export type VocabState = { error: string | null; saved: boolean };

/** Saves the words that differ from the defaults; a blank box goes back to the default. */
export async function saveVocab(_: VocabState, formData: FormData): Promise<VocabState> {
  if (!(await isAdmin())) return { error: "The admin area is locked. Unlock it to change the vocabulary.", saved: false };
  const result = vocabToStore(Object.fromEntries(TERM_KEYS.map((k) => [k, formData.get(k)])));
  if ("error" in result) return { error: result.error, saved: false };
  await prisma.setting.upsert({ where: { key: "vocabulary" }, update: { value: result.value }, create: { key: "vocabulary", value: result.value } });
  // The words appear on every page.
  revalidatePath("/", "layout");
  return { error: null, saved: true };
}
