/** What people say about an app after looking at it: the last review, the readiness checklist and short notes. */
import type { Db } from "@/lib/db";
import { NoteKind, TimeDecision } from "@/generated/prisma/enums";
import { recordThing } from "@/lib/import/things";
import { READINESS, readinessMetric } from "@/lib/metrics";
import { assertUnmoved, attempt, choice, day, dayValue, FormError, text, uuid, type Raw } from "./common";

export const DECISIONS = Object.values(TimeDecision);
export const DECISION_LABEL: Record<TimeDecision, string> = { tolerate: "Keep as it is", invest: "Invest in it", migrate: "Move to something else", eliminate: "Retire it" };
export const NOTE_KINDS = Object.values(NoteKind);
export const NOTE_LABEL: Record<NoteKind, string> = { interview: "From a conversation", question: "Question", decision: "Decision", risk: "Risk" };
export const CHECK_STATES = ["ok", "warn", "risk", "none"] as const;
export const CHECK_LABEL: Record<(typeof CHECK_STATES)[number], string> = { ok: "Done", warn: "Partly", risk: "Missing", none: "Not checked" };

async function live(db: Db, appId: unknown) {
  const id = uuid(appId);
  const app = id ? await db.application.findFirst({ where: { id, archivedAt: null }, select: { id: true } }) : null;
  if (!app) throw new FormError("This app no longer exists.");
  return app.id;
}
const said = (applicationId: string, summary: string) => ({ data: { applicationId, kind: "edit" as const, summary, actor: "Screen edit" } });

type Review = { assessedOn: Date; knowledgeScore: number; timeDecision: string | null; assessedBy: string; summary: string };
export const reviewStamp = (r: Review | null) => (r ? JSON.stringify([dayValue(r.assessedOn), r.knowledgeScore, r.timeDecision, r.assessedBy, r.summary]) : "none");
export const reviewText = (r: Review) => [dayValue(r.assessedOn), `${r.knowledgeScore} of 100`, r.timeDecision && DECISION_LABEL[r.timeDecision as TimeDecision], r.assessedBy && `by ${r.assessedBy}`, r.summary].filter(Boolean).join(" · ");
const NEWEST = [{ assessedOn: "desc" as const }, { createdAt: "desc" as const }];

/** Saves a review. The same day corrects the last one; a later day adds one, and the earlier stays on record. */
export function saveReview(db: Db, appId: unknown, raw: Raw, today = new Date()) {
  return attempt(async () => {
    const applicationId = await live(db, appId);
    const assessedOn = day(raw, "assessedOn", "Date");
    if (!assessedOn) throw new FormError("Date can't be empty.");
    if (assessedOn.getTime() > today.getTime() + 86_400_000) throw new FormError("Date is in the future.");
    const score = text(raw, "knowledgeScore", "How well it is understood", { required: true, max: 3 });
    if (!/^\d+$/.test(score) || Number(score) > 100) throw new FormError("How well it is understood is a number from 0 to 100.");
    const data = {
      assessedOn,
      knowledgeScore: Number(score),
      timeDecision: raw.timeDecision ? choice(raw, "timeDecision", "Direction", DECISIONS) : null,
      assessedBy: text(raw, "assessedBy", "Reviewed by", { max: 80 }),
      summary: text(raw, "summary", "Summary", { max: 2000, multiline: true }),
    };
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "application" WHERE "id" = ${applicationId}::uuid FOR UPDATE`;
      const last = await tx.assessment.findFirst({ where: { applicationId }, orderBy: NEWEST });
      assertUnmoved(raw.was, reviewStamp(last));
      const fixes = last && dayValue(last.assessedOn) === dayValue(assessedOn);
      if (last && last.assessedOn > assessedOn) throw new FormError(`There is already a later review, from ${dayValue(last.assessedOn)}. Use that date or a newer one.`);
      const now = fixes ? await tx.assessment.update({ where: { id: last.id }, data }) : await tx.assessment.create({ data: { applicationId, ...data } });
      await recordThing(tx, { kind: "assessment", id: now.id, label: "Review", field: "review", apps: [applicationId], was: fixes ? last : null, now, oldText: last && reviewText(last), newText: reviewText(now) });
      await tx.activity.create(said(applicationId, "Review saved"));
    });
    return {};
  });
}

/** One line of the readiness checklist. Each answer is kept with its date; the newest one counts. */
export function saveCheck(db: Db, appId: unknown, raw: Raw, now = new Date()) {
  return attempt(async () => {
    const applicationId = await live(db, appId);
    const item = READINESS.find((r) => r.key === raw.item);
    if (!item) throw new FormError("This is no longer on the checklist.");
    const status = choice(raw, "status", "Answer", CHECK_STATES);
    const valueText = text(raw, "note", "Note", { max: 60 }) || (status === "none" ? null : CHECK_LABEL[status].toLowerCase());
    await db.$transaction(async (tx) => {
      const source = await tx.dataSource.upsert({ where: { kind: "manual" }, update: {}, create: { kind: "manual", name: "Manual entry", status: "connected" } });
      const last = await tx.signal.findFirst({ where: { applicationId, metric: readinessMetric(item.key) }, orderBy: [{ capturedAt: "desc" }, { id: "desc" }] });
      const made = await tx.signal.create({ data: { applicationId, dataSourceId: source.id, metric: readinessMetric(item.key), status, valueText, capturedAt: now } });
      const says = (x: { status: string; valueText: string | null }) => [CHECK_LABEL[x.status as keyof typeof CHECK_LABEL], x.valueText].filter((t, i, all) => t && (i === 0 || t.toLowerCase() !== all[0]?.toLowerCase())).join(" · ");
      await recordThing(tx, { kind: "signal", id: made.id, label: item.label, field: `check.${item.key}`, apps: [applicationId], was: null, now: made, oldText: last && says(last), newText: says(made) });
      await tx.activity.create(said(applicationId, `Readiness · ${item.label}: ${CHECK_LABEL[status].toLowerCase()}`));
    });
    return {};
  });
}

export function saveNote(db: Db, appId: unknown, raw: Raw) {
  return attempt(async () => {
    const applicationId = await live(db, appId);
    const data = { kind: choice(raw, "kind", "Kind", NOTE_KINDS), body: text(raw, "body", "Note", { required: true, max: 2000, multiline: true }) };
    const id = uuid(raw.id);
    await db.$transaction(async (tx) => {
      if (id) {
        const now = await tx.note.findFirst({ where: { id, applicationId } });
        if (!now) throw new FormError("This note was removed.");
        assertUnmoved(raw.was, `${now.kind}|${now.body}`);
        const after = await tx.note.update({ where: { id }, data });
        await recordThing(tx, { kind: "note", id, label: "Note", field: "note", apps: [applicationId], was: now, now: after, oldText: now.body, newText: after.body });
      } else {
        const made = await tx.note.create({ data: { applicationId, ...data, author: "Screen edit" } });
        await recordThing(tx, { kind: "note", id: made.id, label: "Note", field: "note", apps: [applicationId], was: null, now: made, oldText: null, newText: made.body });
      }
      await tx.activity.create(said(applicationId, id ? "Note changed" : "Note added"));
    });
    return {};
  });
}

export function removeNote(db: Db, appId: unknown, noteId: unknown) {
  return attempt(async () => {
    const applicationId = await live(db, appId);
    const id = uuid(noteId);
    await db.$transaction(async (tx) => {
      const now = id ? await tx.note.findFirst({ where: { id, applicationId } }) : null;
      if (!now || !(await tx.note.deleteMany({ where: { id: now.id } })).count) throw new FormError("This note was already removed.");
      await recordThing(tx, { kind: "note", id: now.id, label: "Note", field: "note", apps: [applicationId], was: now, now: null, oldText: now.body, newText: null });
      await tx.activity.create(said(applicationId, "Note removed"));
    });
    return {};
  });
}
