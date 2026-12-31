/**
 * What Atlas knows so far, and what each screen may therefore show.
 * Rule for every screen: show what is known, hide what isn't, and say what would unlock it.
 * A widget never turns missing data into a risk.
 */
import type { AppSummary } from "@/lib/portfolio";
import { pair } from "@/lib/contacts";
import { lastSupportDay, supportStatus } from "@/lib/scoring";
import type { AppRow, SupportBand } from "@/lib/rows";

export { SUPPORT_BAND, SUPPORT_ORDER, byAttention, type AppRow, type SupportBand } from "@/lib/rows";

/** The health score takes over colouring once this many apps have one. */
export const SCORE_READY = 3;

const NAMED_ROLES = ["business_owner", "dev_manager", "support", "principal_architect"];

export interface Coverage {
  apps: number;
  /** Apps with at least one named owner, manager or architect. */
  withOwners: number;
  /** Apps with at least one current technology. */
  withStack: number;
  /** Apps with at least one named developer. */
  withDevelopers: number;
  withRepo: number;
  /** Apps with a linked pipeline or security profile. */
  withPipelineOrScan: number;
  assessed: number;
  scored: number;
  /** True once enough apps have a score for score colours and averages to mean something. */
  scoreReady: boolean;
  hasDevelopers: boolean;
}

export function coverage(apps: AppSummary[]): Coverage {
  const count = (test: (a: AppSummary) => boolean) => apps.filter(test).length;
  const scored = count((a) => a.rating.score !== null);
  const withDevelopers = count((a) => a.developers > 0);
  return {
    apps: apps.length,
    withOwners: count((a) => a.people.some((p) => !p.open && NAMED_ROLES.includes(p.role))),
    withStack: count((a) => a.stack.some((s) => s.status === "current")),
    withDevelopers,
    withRepo: count((a) => a.links.repository),
    withPipelineOrScan: count((a) => a.links.pipeline || a.links.security),
    assessed: count((a) => a.assessment !== null),
    scored,
    scoreReady: scored >= SCORE_READY,
    hasDevelopers: withDevelopers > 0,
  };
}

// ───────────────────────────── Support status per app ─────────────────────────────

/**
 * The app's worst support status across its current stack, and the date that decides it: when support ended,
 * or the next day some part loses it. "unknown" when no part has an end date, or when some part still needs
 * confirming with its vendor: one supported part doesn't make the whole app supported.
 * "soon" means patches stop within the cliff window. A part that only gets security fixes, but gets
 * them for longer than that, is still patched, so it counts as supported.
 */
export function appSupport(app: Pick<AppSummary, "stack">, today: Date): { band: SupportBand; detail: string | null; date: Date | null } {
  let soon: { name: string; date: Date } | null = null;
  let next: Date | null = null;
  let ok = false;
  let unconfirmed = false;
  for (const s of app.stack.filter((x) => x.status === "current")) {
    const st = supportStatus(s, today);
    const last = lastSupportDay(s);
    if (st === "ended") return { band: "ended", detail: s.name, date: last };
    if (st === "cliff" && last && (!soon || last < soon.date)) soon = { name: s.name, date: last };
    if (st === "unknown") unconfirmed = true;
    if (st === "full" || st === "security_only") {
      ok = true;
      if (last && (!next || last < next)) next = last;
    }
  }
  if (soon) return { band: "soon", detail: soon.name, date: soon.date };
  return { band: ok && !unconfirmed ? "ok" : "unknown", detail: null, date: next };
}

// ───────────────────────────── List rows ─────────────────────────────

const firstNamed = (app: AppSummary, role: string) => ((p) => (p && !p.open ? p.name : null))(pair(app.people, role).main);

export function appRow(app: AppSummary, today: Date): AppRow {
  const sup = appSupport(app, today);
  return {
    code: app.code,
    name: app.name,
    area: app.area,
    tier: app.tier,
    lifecycle: app.lifecycle,
    manager: firstNamed(app, "dev_manager"),
    owner: firstNamed(app, "business_owner"),
    supporter: firstNamed(app, "support"),
    stack: app.stack
      .filter((s) => s.status === "current")
      .map((s) => s.name)
      .join(" · "),
    support: sup.band,
    supportDetail: sup.detail,
    score: app.rating.score,
    band: app.rating.band,
    developers: app.developers,
    repo: app.links.repository,
  };
}
