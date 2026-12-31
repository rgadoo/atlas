/**
 * Request-time data for the screens. Each loader waits for a request
 * (connection()), so pages are never prerendered at build time when no
 * database is around, and React's cache() shares one load per request.
 */
import { cache } from "react";
import { connection } from "next/server";
import { prisma } from "@/lib/db";
import { loadPortfolio, relinked } from "@/lib/portfolio";
import { readVocab, type Vocab } from "@/lib/vocab";
import { factFields, factRow, STARTERS } from "@/lib/facts/fields";
import { DOC_KIND_LABEL } from "@/lib/documents";
import { appHref } from "@/lib/format";
import type { Thing } from "@/lib/suggest";
import { calendarDay } from "@/lib/scoring";

/** Integrations whose app ends (if any) are not archived: archived apps have no page to link to. */
export const LIVE_FLOW = {
  AND: [
    { OR: [{ fromApplicationId: null }, { fromApplication: { archivedAt: null } }] },
    { OR: [{ toApplicationId: null }, { toApplication: { archivedAt: null } }] },
  ],
};

/** Route params may arrive still percent-encoded; a malformed sequence is kept as typed. */
function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export const getToday = cache(async () => {
  await connection();
  return new Date();
});

export const getPortfolio = cache(async () => loadPortfolio(prisma, await getToday()));

/** The site's words (Settings → Wording), read once per request. */
export const getVocab = cache(async (): Promise<Vocab> => {
  await connection();
  const row = await prisma.setting.findUnique({ where: { key: "vocabulary" } });
  return readVocab(row?.value);
});

/** The fields people added, in the order they are listed. Archived ones are left out. */
export const getCustomFields = cache(async () => {
  await connection();
  return prisma.customField.findMany({ where: { archivedAt: null }, orderBy: [{ sortOrder: "asc" }, { label: "asc" }] });
});

/** Every fact about every app, and what each fact is: what questions are asked of (src/lib/facts). */
export const getFacts = cache(async () => {
  const [apps, today, v, custom, flows, docs] = await Promise.all([
    getPortfolio(),
    getToday(),
    getVocab(),
    getCustomFields(),
    prisma.integration.findMany({
      where: LIVE_FLOW,
      select: { fromApplicationId: true, toApplicationId: true, fromApplication: { select: { name: true } }, toApplication: { select: { name: true } }, fromExternal: { select: { name: true } }, toExternal: { select: { name: true } } },
    }),
    prisma.document.groupBy({ by: ["applicationId"], where: { archivedAt: null, applicationId: { not: null } }, _count: { _all: true } }),
  ]);
  const connected = new Map<string, string[]>();
  const link = (id: string | null, name: string | undefined) => {
    if (id && name) connected.set(id, [...(connected.get(id) ?? []), name]);
  };
  for (const f of flows) {
    link(f.fromApplicationId, f.toApplication?.name ?? f.toExternal?.name);
    link(f.toApplicationId, f.fromApplication?.name ?? f.fromExternal?.name);
  }
  const documents = new Map(docs.map((d) => [d.applicationId!, d._count._all]));
  return { fields: factFields(v, custom), rows: apps.map((a) => factRow(a, { today, v, connected, documents })) };
});

/** Who works on a day, by person id. Empty when no holiday sheet covers it. */
export const getWorking = cache(async (iso: string): Promise<Map<string, boolean>> => {
  await connection();
  const rows = await prisma.workDay.findMany({ where: { day: new Date(iso) }, select: { personId: true, working: true } });
  return new Map(rows.map((r) => [r.personId, r.working]));
});

/** The days a holiday sheet covers, from today on. */
export const getCoverDays = cache(async (): Promise<Date[]> => {
  const from = calendarDay(await getToday());
  const rows = await prisma.workDay.findMany({ where: { day: { gte: from } }, distinct: ["day"], orderBy: { day: "asc" }, select: { day: true }, take: 40 });
  return rows.map((r) => r.day);
});

export const getSavedViews = cache(async () => {
  await connection();
  return prisma.savedView.findMany({ orderBy: [{ pinned: "desc" }, { name: "asc" }] });
});

export const getShell = cache(async () => {
  await connection();
  const [areas, openPositions, apps, sources, people, manual] = await Promise.all([
    prisma.businessArea.findMany({
      orderBy: { sortOrder: "asc" },
      include: { _count: { select: { applications: { where: { archivedAt: null } } } } },
    }),
    prisma.position.count({ where: { status: "open" } }),
    prisma.application.count({ where: { archivedAt: null } }),
    prisma.dataSource.findMany({ where: { status: "connected", kind: { notIn: ["manual", "atlas"] } } }),
    prisma.person.count({ where: { isActive: true } }),
    prisma.dataSource.findUnique({ where: { kind: "manual" } }),
  ]);
  const github = sources.find((s) => s.kind === "github");
  return {
    areas: areas.map((a) => ({ code: a.code, name: a.name, color: a.color, count: a._count.applications })),
    openPositions,
    apps,
    liveSources: sources.length,
    people,
    githubSyncedAt: github?.lastSyncAt ?? null,
    /** True only while the database holds the bundled fictional sample (see prisma/seed.ts). */
    isSample: (manual?.settings as { sample?: string } | null)?.sample === "complete",
  };
});

/** Portfolio score per week for the last 12 weeks, from the nightly atlas.score snapshots. */
export const getScoreTrend = cache(async () => {
  const today = await getToday();
  const since = new Date(today.getTime() - 84 * 86_400_000);
  const rows = await prisma.signal.findMany({
    where: { metric: "atlas.score", capturedAt: { gte: since }, valueNum: { not: null }, application: { archivedAt: null } },
    select: { applicationId: true, valueNum: true, capturedAt: true },
    orderBy: { capturedAt: "asc" },
  });
  // Latest value per app per week, then the average across apps.
  const weeks = new Map<number, Map<string, number>>();
  for (const r of rows) {
    const w = Math.floor((today.getTime() - r.capturedAt.getTime()) / (7 * 86_400_000));
    if (!weeks.has(w)) weeks.set(w, new Map());
    weeks.get(w)!.set(r.applicationId, r.valueNum!);
  }
  return [...weeks.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([, apps]) => Math.round([...apps.values()].reduce((a, b) => a + b, 0) / apps.size));
});

export const getActivity = cache(async (applicationId?: string, take = 8) => {
  await connection();
  return prisma.activity.findMany({
    where: applicationId ? { applicationId } : {},
    orderBy: { occurredAt: "desc" },
    take,
    include: { application: { select: { code: true, name: true, archivedAt: true } } },
  });
});

export interface SignalRow {
  metric: string;
  valueNum: number | null;
  valueText: string | null;
  status: string;
  detail: unknown;
  capturedAt: Date;
  source: string;
}

/** Everything one app's pages need beyond its portfolio summary. */
export const getAppDetail = cache(async (code: string) => {
  const apps = await getPortfolio();
  const key = safeDecode(code).trim().toUpperCase();
  const app = apps.find((a) => a.code.toUpperCase() === key);
  if (!app) return null;
  const today = await getToday();
  const [integrations, notes, latest, links, scoreHistory, documents] = await Promise.all([
    prisma.integration.findMany({
      where: { AND: [{ OR: [{ fromApplicationId: app.id }, { toApplicationId: app.id }] }, LIVE_FLOW] },
      include: { fromApplication: true, toApplication: true, fromExternal: true, toExternal: true, ownerTeam: true },
    }),
    prisma.note.findMany({ where: { applicationId: app.id }, orderBy: { createdAt: "desc" } }),
    prisma.$queryRaw<{ metric: string; value_num: number | null; value_text: string | null; status: string; detail: unknown; captured_at: Date; kind: string }[]>`
      SELECT DISTINCT ON (s.metric) s.metric, s.value_num, s.value_text, s.status::text AS status, s.detail, s.captured_at, d.kind::text AS kind
      FROM signal s JOIN data_source d ON d.id = s.data_source_id
      WHERE s.application_id = ${app.id}::uuid
      ORDER BY s.metric, s.captured_at DESC, s.id DESC`,
    prisma.sourceLink.findMany({ where: { applicationId: app.id }, include: { dataSource: true } }),
    prisma.signal.findMany({
      where: { applicationId: app.id, metric: "atlas.score", valueNum: { not: null }, capturedAt: { gte: new Date(today.getTime() - 84 * 86_400_000) } },
      orderBy: { capturedAt: "asc" },
    }),
    prisma.document.findMany({ where: { applicationId: app.id, archivedAt: null }, orderBy: [{ describesOn: "desc" }, { createdAt: "desc" }], omit: { body: true } }),
  ]);
  const isCurrent = await relinked(prisma, app.id);
  const signals = new Map<string, SignalRow>(
    latest.filter((r) => isCurrent(app.id, r.kind, r.captured_at)).map((r) => [r.metric, { metric: r.metric, valueNum: r.value_num, valueText: r.value_text, status: r.status, detail: r.detail, capturedAt: r.captured_at, source: r.kind }]),
  );
  return { app, integrations, notes, documents, signals, links, scoreHistory };
});

export const getPositions = cache(async () => {
  await connection();
  return prisma.position.findMany({
    where: { status: "open" },
    include: {
      team: true,
      assignments: { where: { application: { archivedAt: null } }, include: { application: { select: { code: true, tier: true } } } },
    },
    orderBy: [{ openedOn: "asc" }, { title: "asc" }],
  });
});

/** Everything with a page of its own, for the search box. */
export const getThings = cache(async (): Promise<Thing[]> => {
  const [apps, people, techs, docs] = await Promise.all([
    getPortfolio(),
    prisma.person.findMany({ where: { isActive: true }, select: { id: true, fullName: true, jobTitle: true, aliases: true } }),
    prisma.technology.findMany({ where: { usedBy: { some: { application: { archivedAt: null } } } }, select: { id: true, name: true, family: true, aliases: true } }),
    prisma.document.findMany({ where: { archivedAt: null }, select: { id: true, title: true, kind: true, application: { select: { name: true } } } }),
  ]);
  return [
    ...apps.map((a) => ({ kind: "app" as const, name: a.name, sub: a.code, href: appHref(a.code), also: [a.catalogId ?? null, a.refs.repository, a.refs.pipeline].filter((x) => x !== null) })),
    ...people.map((p) => ({ kind: "person" as const, name: p.fullName, sub: p.jobTitle ?? "", href: `/people/${p.id}`, also: p.aliases })),
    ...techs.map((t) => ({ kind: "technology" as const, name: t.name, sub: "", href: `/technology/${t.id}`, also: [t.family, ...t.aliases] })),
    ...docs.map((d) => ({ kind: "document" as const, name: d.title, sub: [DOC_KIND_LABEL[d.kind], d.application?.name].filter(Boolean).join(", "), href: `/documents/${d.id}` })),
    ...STARTERS.map((s) => ({ kind: "question" as const, name: s.name, sub: "", href: `/find?${s.query}`, also: [s.description] })),
  ];
});
