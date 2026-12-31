/** One fact for many apps at once: the grid under Add data → Type it in. */
import { tierText } from "@/lib/contacts";
import type { Db } from "@/lib/db";
import { sameText } from "@/lib/same-text";
import { screenChange } from "@/lib/changes";
import { calendarDay } from "@/lib/scoring";
import { factKey } from "@/lib/facts/fields";
import { parseValue, type FieldType } from "@/lib/facts/values";
import type { Prisma } from "@/generated/prisma/client";
import { LIFECYCLE_LABEL, LIFECYCLES, SOURCING_LABEL, SOURCINGS, TIERS } from "./apps";
import { attempt, FormError, MOVED, text, uuid } from "./common";

type Choice = { value: string; label: string };
/** The built-in facts that hold one simple value, so they can be typed in a list. */
export const TYPED: { key: string; type: FieldType; choices?: Choice[]; required?: boolean }[] = [
  { key: "description", type: "long_text" },
  { key: "area", type: "choice", required: true },
  { key: "tier", type: "choice", choices: TIERS.map((t) => ({ value: String(t), label: tierText(t) })) },
  { key: "lifecycle", type: "choice", required: true, choices: LIFECYCLES.map((l) => ({ value: l, label: LIFECYCLE_LABEL[l] })) },
  { key: "sourcing", type: "choice", required: true, choices: SOURCINGS.map((s) => ({ value: s, label: SOURCING_LABEL[s] })) },
];

/** `was` is the answer the grid showed; if Atlas has another one by now, somebody else changed it. */
export type Answer = { id: string; value: string; was?: string };

/** Reads the changed rows the grid sends (as JSON). */
export function parseAnswers(json: unknown): Answer[] {
  let list: unknown;
  try {
    list = JSON.parse(String(json ?? "[]"));
  } catch {
    list = null;
  }
  if (!Array.isArray(list) || list.length > 5000) throw new FormError("The answers couldn't be read. Reload the page and try again.");
  return list.map((a) => ({ id: String(a?.id ?? ""), value: String(a?.value ?? ""), ...(typeof a?.was === "string" ? { was: a.was } : {}) }));
}

/**
 * Saves the answers that differ from what Atlas has, all or none, and records them in each app's history.
 * `from` names where they came from; a source with that name gets the credit and its "last updated" date.
 */
export function saveAnswers(db: Db, key: string, answers: Answer[], from: unknown, now = new Date()) {
  return attempt(async () => {
    const source = text({ f: from }, "f", "Where these came from", { max: 80 });
    const ids = [...new Set(answers.map((a) => uuid(a.id)).filter((x): x is string => !!x))];
    const apps = new Map((await db.application.findMany({ where: { id: { in: ids }, archivedAt: null }, select: { id: true, name: true } })).map((a) => [a.id, a.name]));
    if (apps.size !== new Set(answers.map((a) => a.id)).size) throw new FormError("One of these apps was archived or removed. Reload the page and try again.");
    const feed = source ? await db.dataFeed.findFirst({ where: { name: sameText(source) } }) : null;
    const said = feed?.name ?? source;
    const actor = said ? `Typed in from ${said}` : "Screen edit";

    const builtIn = TYPED.find((t) => t.key === key);
    const field = builtIn ? null : await db.customField.findFirst({ where: { key: key.replace(/^x\./, ""), archivedAt: null } });
    if (!builtIn && (!field || factKey(field.key) !== key)) throw new FormError("This fact no longer exists. Pick another.");
    const areas = key === "area" ? new Set((await db.businessArea.findMany({ select: { id: true } })).map((a) => a.id)) : null;

    const read = (a: Answer): string | null => {
      const where = apps.get(a.id)!;
      if (field) {
        const got = parseValue(field.type, field.options, a.value.replace(/\r\n/g, "\n"));
        if (got.error !== undefined) throw new FormError(`${where}: ${got.error}.`);
        if (got.newOption) throw new FormError(`${where}: pick one of the answers on the list.`);
        return got.value;
      }
      if (key === "description") return text({ d: a.value.replace(/\r\n/g, "\n") }, "d", `${where}: the description`, { max: 2000, multiline: true });
      const ok = areas ? areas.has(a.value) : builtIn!.choices!.some((c) => c.value === a.value);
      if (!a.value && !builtIn!.required) return null;
      if (!ok) throw new FormError(`${where}: pick one of the answers on the list.`);
      return a.value;
    };
    const writes = answers.map((a) => ({ id: a.id, value: read(a), was: a.was?.replace(/\r\n/g, "\n") }));
    const asOf = calendarDay(now);
    const label = field?.label ?? { description: "Description", area: "Business area", tier: "Importance", lifecycle: "Lifecycle", sourcing: "Built by" }[key];
    const { changes } = await screenChange(
      db,
      ids,
      async (tx) => {
        const now = await answersNow(tx, key, field?.id ?? null, ids);
        for (const w of writes) {
          const has = now.get(w.id) ?? "";
          if (w.was !== undefined && w.was !== has && (w.value ?? "") !== has) throw new FormError(`${apps.get(w.id)}: ${MOVED}`);
          if (field) {
            const at = { fieldId: field.id, applicationId: w.id };
            const data = { value: w.value ?? "", source: said || "Screen edit", asOf };
            if (w.value === null) await tx.fieldValue.deleteMany({ where: at });
            else await tx.fieldValue.upsert({ where: { fieldId_applicationId: at }, update: data, create: { ...at, ...data } });
          } else await tx.application.update({ where: { id: w.id }, data: builtInData(key, w.value) });
        }
      },
      {
        actor,
        feedId: feed?.id ?? null,
        note: (ch) => [...new Set(ch.map((c) => c.applicationId))].map((applicationId) => ({ applicationId, kind: "edit" as const, summary: `Updated · ${label}`, actor })),
      },
    );
    const changed = [...new Set(changes.map((c) => c.applicationId))];
    return { changed: changed.length };
  });
}

function builtInData(key: string, value: string | null): Prisma.ApplicationUncheckedUpdateInput {
  if (key === "tier") return { tier: value === null ? null : Number(value) };
  if (key === "area") return { businessAreaId: value! };
  if (key === "lifecycle") return { lifecycle: value as (typeof LIFECYCLES)[number] };
  if (key === "sourcing") return { sourcing: value as (typeof SOURCINGS)[number] };
  return { description: value ?? "" };
}

/** What Atlas has for one fact on these apps, as the grid shows it ("" when there is no answer). */
async function answersNow(tx: Prisma.TransactionClient, key: string, fieldId: string | null, ids: string[]): Promise<Map<string, string>> {
  if (fieldId) return new Map((await tx.fieldValue.findMany({ where: { fieldId, applicationId: { in: ids } } })).map((f) => [f.applicationId, f.value]));
  const apps = await tx.application.findMany({ where: { id: { in: ids } }, select: { id: true, description: true, businessAreaId: true, tier: true, lifecycle: true, sourcing: true } });
  return new Map(apps.map((a) => [a.id, String({ description: a.description, area: a.businessAreaId, tier: a.tier, lifecycle: a.lifecycle, sourcing: a.sourcing }[key] ?? "")]));
}
