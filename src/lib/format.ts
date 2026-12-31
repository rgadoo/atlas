import { calendarDay, type Band } from "@/lib/scoring";
import { SETTINGS } from "@/lib/settings";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const monthYear = (d: Date) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
export const dayMonth = (d: Date) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
/** "3:42 PM", in the team's time zone. */
export const clock = (d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: SETTINGS.timeZone, hour: "numeric", minute: "2-digit" }).format(d);
export const fullDate = (d: Date) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;

/** "Thu, Dec 31": a stored day, with its weekday, for reading a calendar. */
export const weekday = (d: Date) => `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()]}, ${dayMonth(d)}`;

export function ago(d: Date, now: Date): string {
  const mins = Math.round((now.getTime() - d.getTime()) / 60_000);
  if (mins < 60) return `${Math.max(1, mins)} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

/** Whole calendar days from a to b (see calendarDay: stored dates as-is, instants in the team's time zone). */
export const daysBetween = (a: Date, b: Date) => Math.round((calendarDay(b).getTime() - calendarDay(a).getTime()) / 86_400_000);

export const BAND: Record<Band, { label: string; color: string; text: string }> = {
  good: { label: "Good", color: "var(--color-good)", text: "text-good" },
  watch: { label: "Watch", color: "var(--color-watch)", text: "text-watch" },
  // Not "Critical": that word is for how important an app is, not how healthy.
  critical: { label: "At risk", color: "var(--color-critical)", text: "text-critical" },
  not_assessed: { label: "Not assessed", color: "var(--color-na)", text: "text-faint" },
};

export const ACTIVITY_LABEL = { active: "Active", slow: "Slow", dormant: "Dormant", not_synced: "Not synced", no_repo: "No repo" } as const;
export const ACTIVITY_COLOR = {
  active: "var(--color-active)",
  slow: "var(--color-watch)",
  dormant: "var(--color-faint)",
  not_synced: "var(--color-na)",
  no_repo: "var(--color-na)",
} as const;

/** A search param as one string: the first value if it was repeated, undefined if absent. The database refuses \u0000. */
export const firstParam = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.replace(/\u0000/g, "");

/** A page's search params as plain strings (first value of each), e.g. for FilterBar's `params`. */
export function plainParams(sp: Record<string, string | string[] | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) {
    const s = firstParam(v);
    // "saved" only says that a save just happened; carried along, it would say so again.
    if (s && k !== "saved") out[k] = s;
  }
  return out;
}

/** "1 app", "3 apps"; pass the plural for irregular words. */
export const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

/** Link to an app's page; codes may hold any characters, so they are encoded. */
/** The start of a long text, cut at a sentence if one ends early enough, else at a word. */
export function shortText(s: string, max = 240): string {
  const t = s.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(".\n"));
  if (stop > max / 3) return cut.slice(0, stop + 1);
  const word = cut.lastIndexOf(" ");
  return `${cut.slice(0, word > 0 ? word : max).trimEnd()}…`;
}

export const appHref = (code: string, sub = "") => `/applications/${encodeURIComponent(code)}${sub}`;

export const ROLE_LABEL: Record<string, string> = {
  business_owner: "Business owners",
  dev_manager: "Technology owner",
  support: "Support",
  custodian: "Custodian",
  principal_architect: "Principal architect",
  developer: "Staff",
  dba: "DBA",
  analyst: "Analyst",
  other: "Other",
};

/** Stable avatar colour per name. */
const AV = ["#8B7CF6", "#2DD4BF", "#F472B6", "#FBBF24", "#38BDF8", "#A3E635", "#FB923C"];
export function avatarColor(name: string): string {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AV[h % AV.length]!;
}

/** "https://github.com/org/repo.git", "github.com/org/repo" or "org/repo" → "org/repo"; null if it is none of these. */
export function repoRef(input: string): string | null {
  const s = input
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/\/+$/, "");
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(s) ? s : null;
}

/** A linked repository as "org/repo": a bare name takes the org from the GitHub source's settings. */
export function repoName(ref: string, sourceSettings: unknown): string {
  const full = repoRef(ref);
  if (full) return full;
  const org = (sourceSettings as { org?: unknown } | null)?.org;
  return !ref.includes("/") && typeof org === "string" && org ? `${org}/${ref.trim()}` : ref;
}

/** Its github.com address, or null when the org is unknown. Only safe characters make a link. */
export function repoUrl(name: string): string | null {
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(name) ? `https://github.com/${name}` : null;
}

/** The link an app shows for one kind: the primary one, else the most recently changed. */
export function primaryLink<T extends { linkKind: string; status: string; isPrimary: boolean; updatedAt: Date }>(links: T[], kind: string): T | null {
  return (
    links
      .filter((l) => l.linkKind === kind && l.status === "linked")
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || b.updatedAt.getTime() - a.updatedAt.getTime())[0] ?? null
  );
}

/** The text itself when it is a web address. */
export const webUrl = (s: string): string | null => (/^https?:\/\/\S+$/i.test(s) ? s : null);
/** Where a build job lives: its own address, or its path on the build server ("team/job" is /job/team/job/job). */
export const pipelineUrl = (ref: string, base?: string | null): string | null =>
  webUrl(ref) ?? (base && webUrl(base) ? `${base.replace(/\/+$/, "")}/${ref.split("/").filter(Boolean).map((p) => `job/${encodeURIComponent(p)}`).join("/")}` : null);
