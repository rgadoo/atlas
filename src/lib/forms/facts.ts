/** Saves for added fields (Settings → Fields), their answers on an app, and saved questions. */
import type { Db } from "@/lib/db";
import { sameText } from "@/lib/same-text";
import { screenChange } from "@/lib/changes";
import { calendarDay } from "@/lib/scoring";
import { FIELD_TYPES, makeKey, MAX_OPTIONS, parseValue, type FieldType } from "@/lib/facts/values";
import { fromQuery, toQuery, type FactField } from "@/lib/facts/query";
import { factKey } from "@/lib/facts/fields";
import { attempt, choice, FormError, MOVED, text, ticked, uuid, type Raw } from "./common";

/** One answer per line; blanks and repeats (ignoring case) are dropped. */
function optionLines(raw: Raw): string[] {
  const out = new Map<string, string>();
  for (const line of text(raw, "options", "Answers", { max: 5000, multiline: true }).split("\n")) {
    const s = line.replace(/\s+/g, " ").trim();
    if (!s) continue;
    if (s.length > 80) throw new FormError("Each answer is 80 characters at most.");
    if (!out.has(s.toLowerCase())) out.set(s.toLowerCase(), s);
  }
  if (out.size > MAX_OPTIONS) throw new FormError(`${MAX_OPTIONS} answers at most.`);
  return [...out.values()];
}

/** Adds a field (id null) or saves one. Its type is fixed once apps have answers, so none is lost. */
export function saveField(db: Db, id: string | null, raw: Raw) {
  return attempt(async () => {
    const existing = id ? await db.customField.findUnique({ where: { id }, include: { _count: { select: { values: true } } } }) : null;
    if (id && !existing) throw new FormError("This field no longer exists.");
    const label = text(raw, "label", "Name", { required: true, max: 80 });
    const clash = await db.customField.findFirst({ where: { label: sameText(label), ...(existing ? { NOT: { id: existing.id } } : {}) } });
    if (clash) throw new FormError(clash.archivedAt ? `An archived field is already called ${clash.label}. Bring it back instead.` : `There is already a field called ${clash.label}.`);
    const type: FieldType = existing?._count.values ? existing.type : choice(raw, "type", "Kind of answer", FIELD_TYPES, existing?.type);
    let options = type === "choice" ? optionLines(raw) : [];
    if (type === "choice" && existing) {
      // An answer apps already have can't be dropped from the list by accident: combine it into another instead.
      const used = (await db.fieldValue.findMany({ where: { fieldId: existing.id }, distinct: ["value"], select: { value: true } })).map((x) => x.value);
      const missing = existing.options.filter((o) => used.includes(o) && !options.includes(o));
      if (missing.length) throw new FormError(`Some apps still have the answer “${missing[0]}”. Use “Rename or combine answers” to change it.`);
    }
    if (type === "choice" && options.length < 2 && !existing) throw new FormError("Give at least two answers to pick from, one per line.");
    options = options.slice(0, MAX_OPTIONS);
    const data = { label, type, options, help: text(raw, "help", "Explanation", { max: 300 }), groupName: text(raw, "groupName", "Heading", { max: 40 }) || "More facts" };
    if (existing) return { id: (await db.customField.update({ where: { id: existing.id }, data })).id };
    const all = await db.customField.findMany({ select: { key: true, sortOrder: true } });
    const field = await db.customField.create({ data: { ...data, key: makeKey(label, new Set(all.map((f) => f.key))), sortOrder: Math.max(-1, ...all.map((f) => f.sortOrder)) + 1 } });
    return { id: field.id };
  });
}

/** Hides a field everywhere, or brings it back. Its answers are kept either way. */
export function archiveField(db: Db, id: unknown, archive: boolean) {
  return attempt(async () => {
    const key = uuid(id);
    const r = key ? await db.customField.updateMany({ where: { id: key }, data: { archivedAt: archive ? new Date() : null } }) : { count: 0 };
    if (!r.count) throw new FormError("This field no longer exists.");
    return {};
  });
}

/**
 * Renames an answer, or folds it into another one, on every app that has it: "VPN w MFA" → "VPN with MFA".
 * Saved questions that ask for the old answer follow. Each app's history records the change.
 */
export function combineAnswers(db: Db, id: unknown, raw: Raw) {
  return attempt(async () => {
    const key = uuid(id);
    const field = key ? await db.customField.findUnique({ where: { id: key } }) : null;
    if (!field || field.type !== "choice") throw new FormError("This field no longer exists.");
    const from = text(raw, "from", "Answer", { required: true, max: 80 });
    const typed = text(raw, "to", "New answer", { required: true, max: 80 }).replace(/\s+/g, " ");
    if (!field.options.includes(from)) throw new FormError("That answer is no longer on the list. Reload the page.");
    const to = field.options.find((o) => o !== from && o.toLowerCase() === typed.toLowerCase()) ?? typed;
    if (to === from) throw new FormError("Type a different answer.");
    const values = await db.fieldValue.findMany({ where: { fieldId: field.id, value: from }, select: { applicationId: true } });
    await screenChange(db, values.map((x) => x.applicationId), async (tx) => {
      await tx.fieldValue.updateMany({ where: { fieldId: field.id, value: from }, data: { value: to } });
      const options = field.options.includes(to) ? field.options.filter((o) => o !== from) : field.options.map((o) => (o === from ? to : o));
      await tx.customField.update({ where: { id: field.id }, data: { options } });
      const reworded: { id: string; was: string; now: string }[] = [];
      for (const view of await tx.savedView.findMany({ where: { query: { contains: factKey(field.key) } } })) {
        const query = replaceValue(view.query, factKey(field.key), from, to);
        if (query === view.query) continue;
        await tx.savedView.update({ where: { id: view.id }, data: { query } });
        reworded.push({ id: view.id, was: view.query, now: query });
      }
      return reworded;
    }, { views: (r) => r });
    return { apps: values.length };
  });
}

/** A stored question with one answer swapped for another. Its other parts are kept as they are. */
export function replaceValue(query: string, field: string, from: string, to: string): string {
  const p = new URLSearchParams(query);
  // Every key the question mentions counts as known here, so nothing in it is dropped.
  const keys = new Set([...p.getAll("f").map((f) => f.split("~")[0]!), ...(p.get("cols") ?? "").split(","), p.get("group") ?? "", (p.get("sort") ?? "").replace(/^-/, "")].filter(Boolean));
  const fields: FactField[] = [...keys].map((key) => ({ key, label: key, group: "", kind: "text" }));
  const { question } = fromQuery(p, fields);
  if (!p.has("cols")) return withoutColumns({ ...question, filters: swap() });
  return toQuery({ ...question, filters: swap() });
  function swap() {
    return question.filters.map((f) => (f.field === field && (f.op === "is" || f.op === "not") ? { ...f, values: [...new Set(f.values.map((v) => (v === from ? to : v)))] } : f));
  }
  function withoutColumns(q: typeof question) {
    const out = new URLSearchParams(toQuery(q));
    out.delete("cols");
    return out.toString();
  }
}

/** The answers a facts form was opened with, by field key. Empty when it sent none. */
function openedWith(json: unknown): Map<string, string> {
  try {
    const o: unknown = JSON.parse(String(json ?? "{}"));
    return new Map(Object.entries(o && typeof o === "object" ? o : {}).map(([k, v]) => [k, String(v)]));
  } catch {
    return new Map();
  }
}

/**
 * One app's answers to the added fields, from its form ("x.<key>" boxes). A cleared box removes the answer.
 * With "confirm" ticked, answers that didn't change count as checked today too.
 */
export function saveFacts(db: Db, appId: unknown, raw: Raw, now = new Date()) {
  return attempt(async () => {
    const id = uuid(appId);
    const app = id ? await db.application.findUnique({ where: { id }, select: { id: true } }) : null;
    if (!app) throw new FormError("This app no longer exists.");
    const fields = await db.customField.findMany({ where: { archivedAt: null } });
    const asOf = calendarDay(now);
    const opened = openedWith(raw.was);
    const { result: changed } = await screenChange(db, [app.id], async (tx) => {
      const had = new Map((await tx.fieldValue.findMany({ where: { applicationId: app.id } })).map((f) => [f.fieldId, f.value]));
      let n = 0;
      for (const f of fields) {
        const typed = raw[factKey(f.key)];
        if (typeof typed !== "string") continue;
        const got = parseValue(f.type, f.options, typed.replace(/\r\n/g, "\n"));
        if (got.error !== undefined) throw new FormError(`${f.label}: ${got.error}.`);
        if (got.newOption) throw new FormError(`${f.label}: pick one of the answers on its list.`);
        const now = had.get(f.id) ?? null;
        const was = opened.get(f.key);
        if (was !== undefined && was !== (now ?? "")) {
          // Somebody else answered this one meanwhile. A box left alone keeps their answer.
          if ((got.value ?? "") === was) continue;
          if (got.value !== now) throw new FormError(`${f.label}: ${MOVED}`);
        }
        if (now === got.value && (got.value === null || !ticked(raw, "confirm"))) continue;
        n++;
        const at = { fieldId: f.id, applicationId: app.id };
        if (got.value === null) await tx.fieldValue.deleteMany({ where: at });
        else {
          const data = { value: got.value, source: "Screen edit", asOf };
          await tx.fieldValue.upsert({ where: { fieldId_applicationId: at }, update: data, create: { ...at, ...data } });
        }
      }
      return n > 0;
    }, { note: (changes) => (changes.length ? { applicationId: app.id, kind: "edit", summary: `Facts updated · ${changes.map((c) => fields.find((f) => factKey(f.key) === c.field)?.label ?? c.field).join(", ").slice(0, 200)}`, actor: "Screen edit" } : null) });
    return { changed };
  });
}

/** Saves a question under a name. `id` null adds one. */
export function saveView(db: Db, id: string | null, raw: Raw, fields: readonly FactField[]) {
  return attempt(async () => {
    const name = text(raw, "name", "Name", { required: true, max: 80 });
    const data = { name, description: text(raw, "description", "Description", { max: 200 }), query: toQuery(fromQuery(new URLSearchParams(String(raw.query ?? "").slice(0, 8000)), fields).question), pinned: ticked(raw, "pinned") };
    const clash = await db.savedView.findFirst({ where: { name: sameText(name), ...(id ? { NOT: { id } } : {}) } });
    if (clash) throw new FormError(`There is already a saved question called ${clash.name}.`);
    if (id && !(await db.savedView.findUnique({ where: { id } }))) throw new FormError("This saved question was removed.");
    const view = id ? await db.savedView.update({ where: { id }, data }) : await db.savedView.create({ data });
    return { id: view.id, query: view.query };
  });
}
