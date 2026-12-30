import { Fresh } from "@/components/fresh";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { readVocab, type Vocab } from "@/lib/vocab";
import { AdminHeader } from "../admin-ui";
import { VocabForm } from "./vocab-form";

/** Settings → Wording: rename the words Atlas uses for its main things. */
export default async function VocabularyPage() {
  await connection();
  await requireAdmin("/admin/vocabulary");
  const row = await prisma.setting.findUnique({ where: { key: "vocabulary" } });
  // Only the words that were changed; the form shows the defaults as placeholders.
  const all = readVocab(row?.value);
  const stored = (row?.value ?? {}) as Record<string, unknown>;
  const current = Object.fromEntries(Object.entries(all).filter(([k]) => typeof stored[k] === "string")) as Partial<Vocab>;

  return (
    <div className="max-w-[880px]">
      <AdminHeader title="Wording" sub="Use your organisation's words for the menus, titles and labels. " />
      <Fresh><VocabForm current={current} /></Fresh>
    </div>
  );
}
