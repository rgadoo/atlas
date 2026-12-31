/**
 * Sheets with one row per person: a staff or phone list, or a holiday sheet with a column per date. Every tab is
 * read. They fill in people Atlas already knows and never add anybody, so a list of the whole department does no harm.
 */
import { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db";
import { calendarDay } from "@/lib/scoring";
import { alikeFinder, isNone, isSummaryRow, nameKey } from "./cells";
import type { SheetRows } from "./read";
import { readEmail, readPhone } from "./plan";

const NAME = /^(full |employee |staff |person |worker |team member |resource )?names?$|^(employee|staff|person|resource|worker|team member|who)$/;
const EMAIL = /\be-?mail\b/;
const PHONE = /\b(phone|cell|mobile|telephone|tel)\b/;
/** Columns about somebody else: "Reports To Name", "Manager Email". */
const OTHER = /\b(reports? to|manager|owner|custodian|supervisor|lead|emergency|backup|app|application|system|project)\b/;
const head = (s: string) => s.toLowerCase().replace(/[^a-z0-9/-]+/g, " ").trim();

const YES = /^(y|yes|working|work|works|available|remote|wfh|office|on ?-?site|on ?-?call|in (the )?office|✓|✔|☑|✅)(?![\p{L}\p{N}])|^(in|on|true|1)$/iu;
const NO = /^(n|no|not working|off|out|away|leave|pto|vacation|holiday|sick|closed|unavailable|not available|false|0|✗|✘|❌)(?![\p{L}\p{N}])/iu;
/** Being away, wherever it is said: "On vacation", "Annual leave". */
const AWAY = /\b(vacation|pto|holiday|sick|leave|off|out|away|closed|unavailable)\b/i;
const MAYBE = /\b(not|maybe|might|may|tbd|half|am|pm|until|partial|partly)\b|\?/i;
/** A cell in a date column: working, not working, nothing written, or something Atlas can't tell. */
export function readWorking(cell: string): boolean | null | "unclear" {
  const s = cell.trim();
  if (!s || isNone(s)) return null;
  // "Yes/No", left as it was in the form.
  if (/^y(es)?\s*\/\s*no?$/i.test(s)) return "unclear";
  if (NO.test(s)) return false;
  const yes = YES.test(s);
  // "Yes, PTO after lunch" says both.
  if (AWAY.test(s)) return yes || MAYBE.test(s) ? "unclear" : false;
  return yes ? true : "unclear";
}

const MONTH = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** The date a header names ("Working 12/21 Yes/ No", "Thu 24-Dec", "2026-12-24"). Without a year, the one nearest today. */
export function headerDay(header: string, today: Date): Date | null {
  const make = (y: number, m: number, d: number) => {
    const t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t : null;
  };
  const nearest = (m: number, d: number) => {
    const y = today.getUTCFullYear();
    // Sheets are made ahead of time, so a date is taken as past only up to three months back.
    const from = today.getTime() - 92 * 86_400_000;
    return [y - 1, y, y + 1].map((n) => make(n, m, d)).find((t) => t && t.getTime() >= from) ?? null;
  };
  const year = (s: string) => (s.length === 2 ? 2000 + Number(s) : Number(s));
  if (/\b24\s*\/\s*7\b/.test(header)) return null; // round the clock, not a date
  let m = header.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (m) return make(Number(m[1]), Number(m[2]), Number(m[3]));
  m = header.match(/(?<![\d/])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\d/])/);
  if (m) {
    let [mo, d] = [Number(m[1]), Number(m[2])];
    if (mo > 12) [mo, d] = [d, mo];
    return m[3] ? make(year(m[3]), mo, d) : nearest(mo, d);
  }
  m = header.match(/\b(\d{1,2})(?:st|nd|rd|th)?[ -]([a-z]{3})[a-z]*\.?(?:,?[ -](\d{4}))?\b/i) ?? null;
  if (m && MONTH.includes(m[2]!.toLowerCase())) return m[3] ? make(Number(m[3]), MONTH.indexOf(m[2]!.toLowerCase()) + 1, Number(m[1])) : nearest(MONTH.indexOf(m[2]!.toLowerCase()) + 1, Number(m[1]));
  m = header.match(/\b([a-z]{3})[a-z]*\.?[ -](\d{1,2})(?:st|nd|rd|th)?(?:,?[ -](\d{4}))?\b/i);
  if (m && MONTH.includes(m[1]!.toLowerCase())) return m[3] ? make(Number(m[3]), MONTH.indexOf(m[1]!.toLowerCase()) + 1, Number(m[2])) : nearest(MONTH.indexOf(m[1]!.toLowerCase()) + 1, Number(m[2]));
  return null;
}

type Tab = { sheet: string; at: number; name: number; first: number | null; email: number | null; phone: number | null; days: { col: number; day: Date }[]; rows: string[][] };
/** Headers only an application list has. */
const ABOUT_APPS = /^((app|application|system|project|product)( name| title| code| id)?|description|purpose|tier|criticality|lifecycle|tech stack|technology|business owner|technology owner|(it|dev) manager)$/;
/** A workbook where any tab lists applications is read as one, the way it always was. */
export const isPeopleBook = (sheets: readonly SheetRows[], today: Date): boolean =>
  peopleTabs(sheets, today).length > 0 && !sheets.some((s) => s.rows.slice(0, 15).some((r) => r.some((h) => ABOUT_APPS.test(head(h)))));

/** The tabs that list people, and what their columns hold. None means this isn't a people sheet. */
export function peopleTabs(sheets: readonly SheetRows[], today: Date): Tab[] {
  return sheets.flatMap((s): Tab[] => {
    // Titles and notes often sit above the headers.
    for (let at = 0; at < Math.min(15, s.rows.length); at++) {
      const row = s.rows[at]!;
      const heads = row.map(head);
      // An application column makes it an application sheet, whoever else it names.
      if (heads.some((h) => ABOUT_APPS.test(h))) return [];
      const last = heads.findIndex((h) => /^(last|family)( name)?$|^surname$/.test(h));
      const first = heads.findIndex((h) => /^(first|given)( name)?$/.test(h));
      const name = heads.findIndex((h) => NAME.test(h));
      if (name < 0 && (last < 0 || first < 0)) continue;
      const mine = (re: RegExp) => { const i = heads.findIndex((h) => re.test(h) && !OTHER.test(h)); return i < 0 ? null : i; };
      const days = row.flatMap((h, col) => { const day = col === name ? null : headerDay(h, today); return day ? [{ col, day }] : []; });
      const [email, phone] = [mine(EMAIL), mine(PHONE)];
      if (!days.length && email === null && phone === null) continue;
      return [{ sheet: s.name, at, name: name < 0 ? last : name, first: name < 0 ? first : null, email, phone, days, rows: s.rows.slice(at + 1) }];
    }
    return [];
  });
}

/** "Lindon,Oscar W" → "Oscar W Lindon". */
const turned = (s: string) => { const m = s.match(/^([^,]+),\s*([^,]+)$/); return m ? `${m[2]} ${m[1]}` : s; };
const nameIn = (t: Tab, row: string[]) =>
  turned((t.first === null ? (row[t.name] ?? "") : `${row[t.first] ?? ""} ${row[t.name] ?? ""}`).replace(/[([][^)\]]*[)\]]/g, " ").replace(/\s+/g, " ").trim());
/** First and last word only: middle names come and go between sheets. */
const ends = (key: string) => { const w = key.split(" ").filter(Boolean); return w.length > 2 ? `${w[0]} ${w.at(-1)}` : key; };

export type Known = { id: string; name: string; email: string | null; phone: string | null; aliases: string[] };
export type PersonChange = { id: string; name: string; email?: string; phone?: string; days: { day: string; working: boolean }[] };
export type PeoplePlan = {
  changes: PersonChange[];
  days: string[];
  /** Names that may be somebody Atlas knows, asked about before anything is saved. */
  questions: { key: string; raw: string; maybe: { id: string; name: string }[]; answer: string | null }[];
  /** In the sheet, but on no application Atlas has. */
  strangers: string[];
  notes: string[];
};

/** `answers`: nameKey → "same:<id>" or "skip", from the review. `gone`: emails held by people no longer here. */
export function planPeople(tabs: readonly Tab[], known: readonly Known[], answers: Record<string, string> = {}, gone: readonly string[] = []): PeoplePlan {
  const byKey = new Map<string, Known | null>();
  const put = (k: string, p: Known) => byKey.set(k, byKey.has(k) && byKey.get(k)?.id !== p.id ? null : p);
  for (const p of known) for (const n of [p.name, ...p.aliases]) put(nameKey(n), p);
  // A shorter form only counts when it points at one person, and never against a full name.
  const short = new Map<string, Known | null>();
  for (const p of known) { const k = ends(nameKey(p.name)); short.set(k, short.has(k) ? null : p); }
  // "John B Smith" and "John Smith" in one sheet are two people, so the shorter form settles nothing there.
  const written = new Map<string, Set<string>>();
  for (const t of tabs)
    for (const row of t.rows) {
      const key = nameKey(nameIn(t, row));
      if (key) written.set(ends(key), (written.get(ends(key)) ?? new Set()).add(key));
    }
  const byEmail = new Map(known.flatMap((p) => (p.email ? [[p.email.toLowerCase(), p] as const] : [])));
  const byId = new Map(known.map((p) => [p.id, p]));
  const alike = alikeFinder(known.map((p) => ({ key: nameKey(p.name), item: p })));

  const changes = new Map<string, PersonChange>();
  const questions = new Map<string, PeoplePlan["questions"][number]>();
  const strangers = new Set<string>();
  const unclear = new Map<string, number>();
  const kept: string[] = [];
  const held = new Set(gone.map((e) => e.toLowerCase()));
  const taken = new Set([...byEmail.keys(), ...held]);
  const days = new Set<string>();

  for (const t of tabs) {
    for (const row of t.rows) {
      const raw = nameIn(t, row);
      const key = nameKey(raw);
      if (!key || isNone(raw) || isSummaryRow(raw)) continue;
      const mail = t.email === null ? null : readEmail(row[t.email] ?? "");
      const said = answers[key];
      const near = short.get(ends(key)) ?? undefined;
      const crowded = (written.get(ends(key))?.size ?? 0) > 1;
      const p = said?.startsWith("same:") ? byId.get(said.slice(5)) : said === "skip" ? undefined : (mail ? byEmail.get(mail) : undefined) ?? byKey.get(key) ?? (crowded ? undefined : near);
      if (said || !p) {
        const maybe = [...new Set([...(near ? [near] : []), ...alike(key)])].slice(0, 5).map((x) => ({ id: x.id, name: x.name }));
        if (maybe.length) questions.set(key, { key, raw, maybe, answer: said ?? null });
        if (!p) {
          if (!maybe.length) strangers.add(raw);
          continue;
        }
      }
      const c = changes.get(p!.id) ?? { id: p!.id, name: p!.name, days: [] };
      if (mail && !p!.email && !c.email && !taken.has(mail)) { c.email = mail; taken.add(mail); }
      else if (mail && !p!.email && held.has(mail)) kept.push(`${p!.name}: ${mail} belongs to somebody marked as no longer here, so it was left out.`);
      const phone = t.phone === null ? null : readPhone(row[t.phone] ?? "");
      if (phone && !p!.phone) c.phone ??= phone;
      else if (phone && p!.phone && phone.replace(/\D/g, "") !== p!.phone.replace(/\D/g, "")) kept.push(`${p!.name}: Atlas has ${p!.phone}, the sheet says ${phone}. Atlas's was kept.`);
      for (const { col, day } of t.days) {
        const w = readWorking(row[col] ?? "");
        if (w === "unclear") unclear.set(row[col]!.trim().slice(0, 30), (unclear.get(row[col]!.trim().slice(0, 30)) ?? 0) + 1);
        if (typeof w !== "boolean") continue;
        const d = day.toISOString().slice(0, 10);
        days.add(d);
        // The same day on two tabs: the later tab counts.
        c.days = [...c.days.filter((x) => x.day !== d), { day: d, working: w }];
      }
      if (c.email || c.phone || c.days.length) changes.set(p!.id, c);
    }
  }
  return {
    changes: [...changes.values()].sort((a, b) => a.name.localeCompare(b.name)),
    days: [...days].sort(),
    questions: [...questions.values()],
    strangers: [...strangers],
    notes: [...kept, ...[...unclear].map(([w, n]) => `“${w}” (${n === 1 ? "once" : `${n} times`}) doesn't say yes or no, so it was left out.`)],
  };
}

type Tx = Prisma.TransactionClient;
export async function planPeopleRun(db: Db | Tx, run: { rows: unknown; decisions: unknown; createdAt: Date }): Promise<PeoplePlan> {
  const everyone = await db.person.findMany({ select: { isActive: true, id: true, fullName: true, email: true, phone: true, aliases: true } });
  const people = everyone.filter((p) => p.isActive);
  const answers = (run.decisions as { people?: Record<string, string> } | null)?.people ?? {};
  // Dates without a year are read against the day of the upload, so reviewing it later changes nothing.
  return planPeople(peopleTabs(run.rows as SheetRows[], calendarDay(run.createdAt)), people.map((p) => ({ ...p, name: p.fullName })), answers, everyone.flatMap((p) => (!p.isActive && p.email ? [p.email] : [])));
}

/** What undoing needs: what each value was, and what this file made it. */
export type PeopleUndo = { people: { id: string; email?: string; phone?: string; days: { day: string; was: boolean | null; now: boolean }[] }[] };
export const isPeopleRun = (columnMap: unknown): boolean => (columnMap as { people?: unknown } | null)?.people === true;

export class PeopleError extends Error {}
const lock = (tx: Tx) => tx.$executeRaw`SELECT pg_advisory_xact_lock(7264001)`;

export async function applyPeople(db: Db, runId: string, now = new Date()): Promise<void> {
  await db.$transaction(async (tx) => {
    await lock(tx);
    const run = await tx.changeSet.findUnique({ where: { id: runId } });
    if (run?.status !== "draft" || !isPeopleRun(run.columnMap)) throw new PeopleError("This file was already applied or discarded.");
    const plan = await planPeopleRun(tx, run);
    if (plan.questions.some((q) => !q.answer)) throw new PeopleError("Answer who each name is first.");
    if (!plan.changes.length) throw new PeopleError("Nothing in this file is new.");
    const undo: PeopleUndo = { people: [] };
    for (const c of plan.changes) {
      if (c.email || c.phone) await tx.person.update({ where: { id: c.id }, data: { ...(c.email ? { email: c.email } : {}), ...(c.phone ? { phone: c.phone } : {}) } });
      const was = new Map((await tx.workDay.findMany({ where: { personId: c.id, day: { in: c.days.map((d) => new Date(d.day)) } } })).map((d) => [d.day.toISOString().slice(0, 10), d.working]));
      for (const d of c.days) await tx.workDay.upsert({ where: { personId_day: { personId: c.id, day: new Date(d.day) } }, create: { personId: c.id, day: new Date(d.day), working: d.working }, update: { working: d.working } });
      undo.people.push({ id: c.id, email: c.email, phone: c.phone, days: c.days.map((d) => ({ day: d.day, was: was.get(d.day) ?? null, now: d.working })) });
    }
    const counts = { people: plan.changes.length, phones: plan.changes.filter((c) => c.phone).length, emails: plan.changes.filter((c) => c.email).length, days: plan.days, strangers: plan.strangers.length, says: plan.notes };
    await tx.changeSet.update({ where: { id: runId }, data: { status: "applied", appliedAt: now, counts, undo: undo as unknown as Prisma.InputJsonValue } });
    await tx.activity.create({ data: { occurredAt: now, kind: "import", summary: `${plan.changes.length} people updated from ${run.fileName ?? "a sheet"}`, actor: "You" } });
  }, { timeout: 60_000, maxWait: 15_000 });
}

/** Puts back what the file changed. A day a newer sheet also gives stays as that one says. */
export async function undoPeople(db: Db, runId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    await lock(tx);
    const run = await tx.changeSet.findUnique({ where: { id: runId } });
    if (run?.status !== "applied" || !run.undo) throw new PeopleError("This import was already undone.");
    const later = (await tx.changeSet.findMany({ where: { status: "applied", source: "import", appliedAt: { gt: run.appliedAt! }, NOT: { undo: { equals: Prisma.DbNull } } }, orderBy: { appliedAt: "asc" }, select: { id: true, columnMap: true, undo: true } })).filter((s) => isPeopleRun(s.columnMap));
    const told = new Set<string>();
    /** The next sheet with this day, told what was there before this one, so undoing both in any order ends where it began. */
    const handOn = (id: string, day: string, was: boolean | null) => {
      for (const s of later) {
        const next = (s.undo as unknown as PeopleUndo).people.find((x) => x.id === id)?.days.find((x) => x.day === day);
        if (!next) continue;
        next.was = was;
        told.add(s.id);
        return true;
      }
      return false;
    };
    for (const p of (run.undo as unknown as PeopleUndo).people) {
      if (p.email) await tx.person.updateMany({ where: { id: p.id, email: p.email }, data: { email: null } });
      if (p.phone) await tx.person.updateMany({ where: { id: p.id, phone: p.phone }, data: { phone: null } });
      for (const d of p.days) {
        if (handOn(p.id, d.day, d.was)) continue;
        const where = { personId: p.id, day: new Date(d.day), working: d.now };
        if (d.was === null) await tx.workDay.deleteMany({ where });
        else await tx.workDay.updateMany({ where, data: { working: d.was } });
      }
    }
    for (const s of later) if (told.has(s.id)) await tx.changeSet.update({ where: { id: s.id }, data: { undo: s.undo as Prisma.InputJsonValue } });
    await tx.changeSet.update({ where: { id: runId }, data: { status: "undone" } });
  }, { timeout: 60_000, maxWait: 15_000 });
}
