/**
 * Scoring rules: the overall score and flags.
 * Pure functions: facts in, judgements out. No database access here,
 * so every rule is easy to test and to explain.
 */
import { SETTINGS } from "@/lib/settings";

// ───────────────────────────── Support status ─────────────────────────────

export type SupportStatus =
  | "ended"
  | "cliff"
  | "security_only"
  | "full"
  | "note"
  | "unknown";

export interface SupportDates {
  supportEnd: Date | null;
  securityEnd: Date | null;
  supportNote: string | null;
}

/**
 * A value as a calendar date. Date-only columns (support dates) arrive as midnight UTC and are
 * already calendar dates, so they are kept as they are; any other instant (now, a commit time)
 * is converted to its date in the team's time zone.
 */
export function calendarDay(d: Date, timeZone: string = SETTINGS.timeZone): Date {
  const isDateOnly = d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0;
  return isDateOnly ? d : startOfDay(d, timeZone);
}

/** Same day n months later, clamped to the month's last day (Feb 29 + 12 months = Feb 28). */
export function addMonths(d: Date, months: number): Date {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), lastDay), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()));
}

/**
 * The calendar date `d` falls on in the team's time zone, as midnight UTC (the form support
 * dates are stored in). At 7pm US Central time on Dec 9 it's already Dec 10 in UTC; this says Dec 9.
 */
export function startOfDay(d: Date, timeZone: string = SETTINGS.timeZone): Date {
  if (timeZone === "UTC") return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return new Date(`${ymd}T00:00:00Z`);
}

/**
 * The last day a version gets any fix: the later of the security and full-support end dates
 * (taking the later one guards against the two being entered the wrong way round).
 */
export function lastSupportDay(t: SupportDates): Date | null {
  if (t.securityEnd && t.supportEnd) return t.securityEnd > t.supportEnd ? t.securityEnd : t.supportEnd;
  return t.securityEnd ?? t.supportEnd;
}

/** The end date is the last supported day, so support has ended only from the day after. */
export function supportStatus(t: SupportDates, today: Date): SupportStatus {
  const last = lastSupportDay(t);
  if (!last) return t.supportNote ? "note" : "unknown";
  const day = startOfDay(today);
  if (last < day) return "ended";
  if (last <= addMonths(day, SETTINGS.cliffMonths)) return "cliff";
  if (t.supportEnd && t.supportEnd < day) return "security_only";
  return "full";
}

export const SUPPORT_LABEL: Record<SupportStatus, string> = {
  ended: "Ended",
  cliff: "Ends within 12 months",
  security_only: "Security fixes only",
  full: "Full support",
  note: "Support note",
  unknown: "Confirm vendor support",
};

const SUPPORT_SCORE: Partial<Record<SupportStatus, number>> = {
  ended: 0,
  cliff: 25,
  security_only: 40,
  full: 100,
};

// ───────────────────────────── Factors ─────────────────────────────

export interface StackItem extends SupportDates {
  name: string;
  status: "current" | "target";
  advisory?: string | null;
}

/** Tech currency: average of the scored current items; undated items are left out. */
export function techCurrency(stack: StackItem[], today: Date): number | null {
  const scores = stack
    .filter((s) => s.status === "current")
    .map((s) => SUPPORT_SCORE[supportStatus(s, today)])
    .filter((n): n is number => n !== undefined);
  if (scores.length === 0) return null;
  return scores.reduce((a, b) => a + b, 0) / scores.length;
}

export interface SecurityFacts {
  /** null = no Veracode data. */
  policyPassed: boolean | null;
  veryHighFlaws: number;
  highFlaws: number;
  criticalDependencyAlerts: number;
  secretsExposed: number;
  /** false when no security source has reported anything for this app. */
  hasData: boolean;
}

export function security(f: SecurityFacts): number | null {
  if (!f.hasData) return null;
  // No scan and nothing wrong elsewhere is "nobody looked", not a perfect score.
  if (f.policyPassed === null && !f.veryHighFlaws && !f.highFlaws && !f.criticalDependencyAlerts && !f.secretsExposed) return null;
  let s = 100;
  if (f.policyPassed === false) s -= 30;
  s -= 10 * f.veryHighFlaws;
  s -= 5 * f.highFlaws;
  s -= 10 * f.criticalDependencyAlerts;
  if (f.secretsExposed > 0) s -= 40;
  return Math.max(0, s);
}

/** Only apps in active development are expected to have commits. */
export function activity(f: {
  lifecycle: string;
  commits90d: number | null;
}): number | null {
  if (f.lifecycle !== "active") return null;
  if (f.commits90d === null) return null;
  if (f.commits90d <= 0) return 0;
  // Few changes can simply mean a stable app: only one nobody touches at all counts against it.
  return Math.min(100, Math.max(50, (f.commits90d / SETTINGS.activeCommitBenchmark) * 100));
}

export interface StaffingFacts {
  /** false when no one at all (person or position) is recorded on the app yet. */
  hasPeopleData?: boolean;
  /** Named people in the developer role. */
  developers: number;
  openPositions: number;
  hasArchitect: boolean;
  /** How many apps the lead developer works on (null = no lead). */
  leadAppCount: number | null;
}

/** null when nobody is recorded yet: missing data is not the same as no staff. */
export function staffing(f: StaffingFacts): number | null {
  if (f.hasPeopleData === false) return null;
  if (f.developers === 0) return 0;
  let s = 100;
  if (f.developers === 1) s -= 40;
  s -= 15 * f.openPositions;
  if (!f.hasArchitect) s -= 20;
  if (f.leadAppCount !== null && f.leadAppCount > SETTINGS.leadOverloadApps)
    s -= 20;
  return Math.max(0, s);
}

// ───────────────────────────── Overall score ─────────────────────────────

export type Band = "good" | "watch" | "critical" | "not_assessed";

export interface Factors {
  tech: number | null;
  security: number | null;
  activity: number | null;
  staffing: number | null;
  knowledge: number | null;
}

export const FACTOR_LABEL: Record<keyof Factors, string> = {
  tech: "Up-to-date technology",
  security: "Security",
  activity: "Code activity",
  staffing: "Staffing",
  knowledge: "How well it is understood",
};
/** What each factor looks at, and why it can be missing. */
export const FACTOR_HELP: Record<keyof Factors, { about: string; missing: string }> = {
  tech: { about: "How much of its technology is still kept up by its maker. Parts that only get security fixes count for less than half, outdated parts for nothing", missing: "no technology with support dates is recorded" },
  security: { about: "Security scans, library alerts and exposed secrets", missing: "no security scan has reported" },
  activity: { about: "Commits in the last 90 days", missing: "only apps in active development with a linked repository are expected to have commits" },
  staffing: { about: "Developers, open positions and an architect", missing: "nobody is recorded yet" },
  knowledge: { about: "The score given at its last review", missing: "it hasn't been reviewed" },
};

export interface Rating {
  score: number | null;
  band: Band;
  factors: Factors;
  /** True when something is failing right now, which holds the score below "Good". */
  held?: boolean;
}

export function bandFor(score: number): Exclude<Band, "not_assessed"> {
  if (score >= SETTINGS.bands.good) return "good";
  if (score >= SETTINGS.bands.watch) return "watch";
  return "critical";
}

/**
 * Score = average of the factors that have data.
 * While a build, scan or library alert is failing it can't be "Good", whatever the average says.
 * No assessment (knowledge null) → not assessed; fewer than 3 factors → no score.
 */
export function rate(factors: Factors, failing = false): Rating {
  if (factors.knowledge === null)
    return { score: null, band: "not_assessed", factors };
  const vals = Object.values(factors).filter((v): v is number => v !== null && Number.isFinite(v));
  if (vals.length < SETTINGS.minFactors)
    return { score: null, band: "not_assessed", factors };
  const average = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  const held = failing && average >= SETTINGS.bands.good;
  const score = held ? SETTINGS.bands.good - 1 : average;
  return { score, band: bandFor(score), factors, ...(held && { held }) };
}

// ───────────────────────────── Activity status ─────────────────────────────

export type ActivityStatus = "active" | "slow" | "dormant" | "not_synced" | "no_repo";

export function activityStatus(
  f: { hasRepo: boolean; lastCommitAt: Date | null },
  today: Date,
): ActivityStatus {
  if (!f.hasRepo) return "no_repo";
  if (!f.lastCommitAt) return "not_synced";
  // Whole calendar days, like every other date rule here.
  const days = (startOfDay(today).getTime() - startOfDay(f.lastCommitAt).getTime()) / 86_400_000;
  if (days <= SETTINGS.activeDays) return "active";
  if (days <= SETTINGS.slowDays) return "slow";
  return "dormant";
}

// ───────────────────────────── Flags ─────────────────────────────

export type Tone = "risk" | "warn" | "info";

export interface Flag {
  key: string;
  label: string;
  tone: Tone;
}

export function flags(
  f: {
    stack: StackItem[];
    openPositions: number;
    hasArchitect: boolean;
    developers: number;
    hasPeopleData?: boolean;
  },
  today: Date,
): Flag[] {
  // Missing data is "info" (grey), never a risk colour: "no architect" may only mean nobody filled it in yet.
  const out: Flag[] = [];
  for (const s of f.stack.filter((x) => x.status === "current")) {
    const st = supportStatus(s, today);
    if (st === "ended")
      out.push({ key: `ended:${s.name}`, label: `${s.name} is outdated`, tone: "risk" });
    else if (st === "cliff")
      out.push({ key: `cliff:${s.name}`, label: `${s.name} outdated soon`, tone: "warn" });
    else if (st === "unknown")
      out.push({ key: `unknown:${s.name}`, label: `${s.name}: confirm vendor support`, tone: "info" });
    if (s.advisory)
      out.push({ key: `advisory:${s.name}`, label: s.advisory, tone: "warn" });
  }
  if (f.hasPeopleData === false) {
    out.push({ key: "no-people", label: "No people recorded", tone: "info" });
    return out;
  }
  if (f.openPositions > 0)
    out.push({
      key: "open",
      label: f.openPositions === 1 ? "1 open position" : `${f.openPositions} open positions`,
      tone: "warn",
    });
  if (!f.hasArchitect) out.push({ key: "no-architect", label: "No architect", tone: "info" });
  if (f.developers === 1) out.push({ key: "single-dev", label: "Single developer", tone: "warn" });
  if (f.developers === 0) out.push({ key: "no-dev", label: "No developer", tone: "info" });
  return out;
}

// ───────────────────────────── Owning team ─────────────────────────────

/** The lead developer's team; with no lead, the team most developers belong to. */
export function owningTeam(
  devs: { teamName: string | null; isLead: boolean }[],
): string | null {
  const lead = devs.find((d) => d.isLead && d.teamName);
  if (lead) return lead.teamName;
  const counts = new Map<string, number>();
  for (const d of devs)
    if (d.teamName) counts.set(d.teamName, (counts.get(d.teamName) ?? 0) + 1);
  let best: string | null = null;
  let max = 0;
  for (const [team, n] of counts)
    if (n > max || (n === max && best !== null && team < best)) {
      best = team;
      max = n;
    }
  return best;
}
