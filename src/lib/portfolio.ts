/**
 * Loads the portfolio and works out every judgement (scores, flags, activity
 * status) from stored facts. Used by the screens and by the nightly snapshot.
 * At ~70 apps it is simplest and fast enough to load everything and score in memory.
 */
import type { Db } from "@/lib/db";
import { M } from "@/lib/metrics";
import {
  activity,
  activityStatus,
  flags as computeFlags,
  rate as computeRating,
  owningTeam,
  security,
  staffing,
  techCurrency,
  type ActivityStatus,
  type Flag,
  type Rating,
  type StackItem,
} from "@/lib/scoring";

export interface StackEntry extends StackItem {
  id: string;
  family: string;
  category: string;
}

export interface PersonOnApp {
  /** Assignment id: unique per row, unlike names. */
  key: string;
  positionId: string | null;
  role: string;
  name: string;
  initials: string;
  isPrimary: boolean;
  open: boolean;
  personId: string | null;
  teamName: string | null;
  jobTitle: string | null;
}

export interface AppSummary {
  id: string;
  code: string;
  name: string;
  description: string;
  tier: number | null;
  lifecycle: string;
  sourcing: string;
  dataTags: string[];
  area: { code: string; name: string; color: string };
  team: string | null;
  stack: StackEntry[];
  people: PersonOnApp[];
  developers: number;
  openPositions: number;
  hasArchitect: boolean;
  lead: { personId: string; name: string; appCount: number } | null;
  assessment: { assessedOn: Date; knowledgeScore: number; timeDecision: string | null } | null;
  activity: { status: ActivityStatus; commits90d: number | null; lastCommitAt: Date | null; weekly: number[] };
  security: { policy: string | null; findings: Record<string, number> | null; alerts: Record<string, number> | null };
  rating: Rating;
  flags: Flag[];
  links: { repository: boolean; pipeline: boolean; security: boolean };
  /** Answers to added fields (Settings → Fields), by field key. A field with no answer is left out. */
  facts: Record<string, { value: string; asOf: Date; source: string }>;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0]!.toUpperCase())
    .slice(0, 2)
    .join("");
}

interface LatestSignal {
  application_id: string;
  metric: string;
  value_num: number | null;
  value_text: string | null;
  detail: unknown;
}

/** Latest value of each metric for each app (Postgres DISTINCT ON). */
async function latestSignals(db: Db): Promise<Map<string, Map<string, LatestSignal>>> {
  const rows = await db.$queryRaw<LatestSignal[]>`
    SELECT DISTINCT ON (application_id, metric)
           application_id, metric, value_num, value_text, detail
    FROM signal
    WHERE metric <> 'atlas.score'
    ORDER BY application_id, metric, captured_at DESC, id DESC`;
  const byApp = new Map<string, Map<string, LatestSignal>>();
  for (const r of rows) {
    if (!byApp.has(r.application_id)) byApp.set(r.application_id, new Map());
    byApp.get(r.application_id)!.set(r.metric, r);
  }
  return byApp;
}

async function weeklyCommits(db: Db, today: Date): Promise<Map<string, number[]>> {
  const rows = await db.signal.findMany({
    where: { metric: M.commitsWeek, capturedAt: { gte: new Date(today.getTime() - 27 * 7 * 86_400_000) } },
    orderBy: { capturedAt: "asc" },
    select: { applicationId: true, valueNum: true },
  });
  const out = new Map<string, number[]>();
  for (const r of rows) {
    if (!out.has(r.applicationId)) out.set(r.applicationId, []);
    out.get(r.applicationId)!.push(r.valueNum ?? 0);
  }
  for (const [k, v] of out) out.set(k, v.slice(-26));
  return out;
}

/** Stack order on screens: web → runtime → data → host. */
export const CATEGORY_ORDER = ["framework", "runtime", "data_access", "language", "tool", "database", "os", "hosting"];
export const LAYER: Record<string, string> = {
  framework: "Web",
  runtime: "Runtime",
  data_access: "Runtime",
  language: "Runtime",
  tool: "Runtime",
  database: "Data",
  os: "Host",
  hosting: "Host",
};
const byLayer = (x: { technology: { category: string; name: string } }, y: { technology: { category: string; name: string } }) =>
  CATEGORY_ORDER.indexOf(x.technology.category) - CATEGORY_ORDER.indexOf(y.technology.category) ||
  x.technology.name.localeCompare(y.technology.name);

/** A finite number or null: signal values come from outside tools and are not trusted. */
const finite = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const num = (s?: LatestSignal) => finite(s?.value_num);
/** Severity counts from a signal's detail JSON; anything non-numeric counts as 0. */
const counts = (s?: LatestSignal): Record<string, number> | null => {
  if (!s?.detail || typeof s.detail !== "object" || Array.isArray(s.detail)) return null;
  return Object.fromEntries(Object.entries(s.detail as Record<string, unknown>).map(([k, v]) => [k, Math.max(0, finite(v) ?? 0)]));
};
const validDate = (text?: string | null) => {
  if (!text) return null;
  const d = new Date(text);
  return Number.isNaN(d.getTime()) ? null : d;
};

export async function loadPortfolio(
  db: Db,
  today: Date,
  where: { code?: string } = {},
): Promise<AppSummary[]> {
  const [apps, signals, weekly, devCounts] = await Promise.all([
    db.application.findMany({
      where: { archivedAt: null, ...(where.code ? { code: where.code } : {}) },
      orderBy: [{ businessArea: { sortOrder: "asc" } }, { name: "asc" }],
      include: {
        businessArea: true,
        stack: { include: { technology: true } },
        // Stable order, so "the lead" is the same on every request even if a sheet marks two.
        assignments: {
          include: { person: { include: { team: true } }, position: { include: { team: true } } },
          orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }, { id: "asc" }],
        },
        assessments: { orderBy: [{ assessedOn: "desc" }, { createdAt: "desc" }], take: 1 },
        sourceLinks: { where: { status: "linked" } },
        facts: { where: { field: { archivedAt: null } }, include: { field: { select: { key: true } } } },
      },
    }),
    latestSignals(db),
    weeklyCommits(db, today),
    db.assignment.groupBy({
      by: ["personId"],
      where: { role: "developer", personId: { not: null }, application: { archivedAt: null } },
      _count: { _all: true },
    }),
  ]);

  const appsPerDev = new Map(devCounts.map((r) => [r.personId!, r._count._all]));

  return apps.map((a) => {
    const sig = signals.get(a.id) ?? new Map<string, LatestSignal>();

    const stack: StackEntry[] = [...a.stack].sort(byLayer).map((s) => ({
      id: s.technology.id,
      name: s.technology.name,
      family: s.technology.family,
      category: s.technology.category,
      status: s.status,
      supportEnd: s.technology.supportEnd,
      securityEnd: s.technology.securityEnd,
      supportNote: s.technology.supportNote,
      advisory: s.technology.advisory,
    }));

    const people: PersonOnApp[] = a.assignments.map((x) => ({
      key: x.id,
      positionId: x.positionId,
      role: x.role,
      name: x.person?.fullName ?? x.position?.title ?? "Unknown",
      initials: x.person ? initials(x.person.fullName) : "+",
      isPrimary: x.isPrimary,
      open: !x.person,
      personId: x.personId,
      teamName: x.person?.team?.name ?? x.position?.team?.name ?? null,
      jobTitle: x.person?.jobTitle ?? x.position?.title ?? null,
    }));

    const devs = a.assignments.filter((x) => x.role === "developer" && x.person);
    const openPositions = a.assignments.filter((x) => x.position && x.position.status === "open").length;
    const hasArchitect = a.assignments.some((x) => x.role === "principal_architect" && x.person);
    const leadAsg = devs.find((x) => x.isPrimary);
    const lead = leadAsg
      ? { personId: leadAsg.personId!, name: leadAsg.person!.fullName, appCount: appsPerDev.get(leadAsg.personId!) ?? 1 }
      : null;

    const linkKinds = new Set(a.sourceLinks.map((l) => l.linkKind));
    // Repository signals only count while a repository is linked.
    const hasRepo = linkKinds.has("repository");
    const commits90d = hasRepo ? num(sig.get(M.commits90d)) : null;
    const lastCommitAt = hasRepo ? validDate(sig.get(M.lastCommitAt)?.value_text) : null;

    const findings = counts(sig.get(M.veracodeFindings));
    const alerts = counts(sig.get(M.depsAlerts));
    const policy = sig.get(M.veracodePolicy)?.value_text ?? null;
    const secrets = num(sig.get(M.secretsExposed));
    const hasSecurityData = policy !== null || findings !== null || alerts !== null || secrets !== null;

    const assessment = a.assessments[0] ?? null;

    const factors = {
      tech: techCurrency(stack, today),
      security: security({
        hasData: hasSecurityData,
        // A conditional pass is still a pass; only "fail" takes the policy penalty.
        policyPassed: policy === null ? null : policy !== "fail",
        veryHighFlaws: findings?.veryHigh ?? 0,
        highFlaws: findings?.high ?? 0,
        criticalDependencyAlerts: alerts?.critical ?? 0,
        secretsExposed: secrets ?? 0,
      }),
      activity: activity({ lifecycle: a.lifecycle, commits90d }),
      staffing: staffing({
        hasPeopleData: a.assignments.length > 0,
        developers: devs.length,
        openPositions,
        hasArchitect,
        leadAppCount: lead?.appCount ?? null,
      }),
      knowledge: assessment?.knowledgeScore ?? null,
    };

    return {
      id: a.id,
      code: a.code,
      name: a.name,
      description: a.description,
      tier: a.tier,
      lifecycle: a.lifecycle,
      sourcing: a.sourcing,
      dataTags: a.dataTags,
      area: { code: a.businessArea.code, name: a.businessArea.name, color: a.businessArea.color },
      team: owningTeam(devs.map((d) => ({ teamName: d.person!.team?.name ?? null, isLead: d.isPrimary }))),
      stack,
      people,
      developers: devs.length,
      openPositions,
      hasArchitect,
      lead,
      assessment: assessment
        ? { assessedOn: assessment.assessedOn, knowledgeScore: assessment.knowledgeScore, timeDecision: assessment.timeDecision }
        : null,
      activity: {
        status: activityStatus({ hasRepo, lastCommitAt }, today),
        commits90d,
        lastCommitAt,
        weekly: weekly.get(a.id) ?? [],
      },
      security: { policy, findings, alerts },
      rating: computeRating(factors),
      flags: computeFlags({ stack, openPositions, hasArchitect, developers: devs.length, hasPeopleData: a.assignments.length > 0 }, today),
      links: {
        repository: hasRepo,
        pipeline: linkKinds.has("pipeline"),
        security: linkKinds.has("security_profile"),
      },
      facts: Object.fromEntries(a.facts.map((f) => [f.field.key, { value: f.value, asOf: f.asOf, source: f.source }])),
    };
  });
}
