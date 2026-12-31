/**
 * What needs someone's attention on one app, worst first. Every screen that says so (the front page,
 * the app's own page, cards, questions and exports) reads this one list, so they can't disagree.
 * Only known facts become a concern; something nobody recorded yet is a gap ("info"), never a risk.
 */
import type { AppSummary } from "@/lib/portfolio";
import { callOrder } from "@/lib/contacts";
import { dayMonth, monthYear, plural } from "@/lib/format";
import { calendarDay, lastSupportDay, supportStatus, type Tone } from "@/lib/scoring";

/** The kinds of concern, worst first. These are also the answers of the "Needs attention" fact. */
export const CONCERNS = [
  "Failed security scan",
  "Exposed secret",
  "Critical security alert",
  "Failing build",
  "Outdated software",
  "Software outdated soon",
  "No developer",
  "One developer",
  "Open position",
  "Failing tests",
  "Few tests",
  "Unstable build",
  "No architect",
  "No technology recorded",
] as const;
export type ConcernKind = (typeof CONCERNS)[number];

export interface Concern {
  kind: ConcernKind;
  tone: Tone;
  /** A full sentence without its full stop. */
  text: string;
  /** The tab of the app's page that explains it. */
  tab: "/pulse" | "/technology" | "/people";
}

/** Below this share of tested code, coverage is worth a mention. */
export const LOW_COVERAGE = 40;

export function concerns(app: AppSummary, today: Date): Concern[] {
  const out: Concern[] = [];
  const add = (kind: ConcernKind, tone: Tone, tab: Concern["tab"], text: string) => out.push({ kind, tone, tab, text });
  const { policy, findings, alerts, secrets } = app.security;
  // Tools report now and then: the day says how old the news is.
  const on = (d?: Date | null) => (d ? ` on ${dayMonth(calendarDay(d))}` : "");
  const { build, testsFailed, testsPassed, coverage } = app.health;

  if (policy === "fail") {
    const high = (findings?.veryHigh ?? 0) + (findings?.high ?? 0);
    add("Failed security scan", "risk", "/pulse", `Failed its last security scan${on(app.security.scannedAt)}${high ? `, with ${plural(high, "serious finding")}` : ""}`);
  }
  if (secrets) add("Exposed secret", "risk", "/pulse", `${plural(secrets, "password or key", "passwords or keys")} exposed in the code`);
  if (alerts?.critical) add("Critical security alert", "risk", "/pulse", `${plural(alerts.critical, "critical security hole")} known in software it is built from`);
  if (build === "failed") add("Failing build", "risk", "/pulse", `Its latest version could not be built${on(app.health.builtAt)}`);

  const current = app.stack.filter((s) => s.status === "current");
  const target = app.stack.find((s) => s.status === "target");
  // Parts that go out together (.NET and its libraries) are one thing to act on.
  const groups = new Map<string, { st: string; last: Date; names: string[] }>();
  for (const s of current) {
    const st = supportStatus(s, today);
    const last = lastSupportDay(s);
    if (!last || (st !== "ended" && st !== "cliff")) continue;
    const key = `${st} ${monthYear(last)}`;
    const g = groups.get(key) ?? { st, last, names: [] };
    g.names.push(s.name);
    groups.set(key, g);
  }
  for (const { st, last, names } of groups.values()) {
    const many = names.length > 1;
    const what = many ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]!;
    if (st === "ended") add("Outdated software", "risk", "/technology", `No security fixes since ${monthYear(last)} for ${what}${target ? `. Moving to ${target.name}` : ""}`);
    if (st === "cliff") add("Software outdated soon", "warn", "/technology", `No more security fixes after ${monthYear(last)} for ${what}`);
  }

  if (app.people.length) {
    if (!app.developers) add("No developer", "info", "/people", "No developer named");
    if (app.developers === 1) add("One developer", "warn", "/people", "Only one developer knows it");
    if (app.openPositions) add("Open position", "warn", "/people", plural(app.openPositions, "open position"));
    if (!app.hasArchitect) add("No architect", "info", "/people", "No principal architect named");
  }
  if (testsFailed) add("Failing tests", "warn", "/pulse", `${testsFailed} of ${(testsFailed + (testsPassed ?? 0)).toLocaleString("en-US")} tests failed`);
  if (coverage !== null && coverage < LOW_COVERAGE) add("Few tests", "warn", "/pulse", `Tests cover only ${Math.round(coverage)}% of the code`);
  if (build === "unstable") add("Unstable build", "warn", "/pulse", `The latest build was unstable${on(app.health.builtAt)}`);
  if (!current.length) add("No technology recorded", "info", "/technology", "No technology recorded");

  const tone = { risk: 0, warn: 1, info: 2 };
  return out.sort((a, b) => tone[a.tone] - tone[b.tone] || CONCERNS.indexOf(a.kind) - CONCERNS.indexOf(b.kind));
}

/** Who to call first about an app: whoever supports it, else the technology owner, the lead developer, the owner. */
export const firstContact = (app: Pick<AppSummary, "people">) => callOrder(app.people)[0] ?? null;

/** A review that says the app should go is news the health line must not leave out. */
const VERDICT: Record<string, string> = { eliminate: "retiring it", migrate: "moving to something else" };

/** What the last review says should happen to the app, when that is not to keep it. */
export function verdictOf(app: AppSummary): string | null {
  const verdict = VERDICT[app.assessment?.timeDecision ?? ""];
  return verdict ? `The last review, in ${monthYear(app.assessment!.assessedOn)}, recommends ${verdict}.` : null;
}

/** The state of an app in one everyday sentence. */
export function stateOf(app: AppSummary, today: Date): string {
  const all = concerns(app, today);
  const kinds = (tone: Tone) => [...new Set(all.filter((c) => c.tone === tone).map((c) => c.kind.toLowerCase()))];
  const list = (k: string[]) => (k.length > 3 ? `${k.slice(0, 2).join(", ")} and ${k.length - 2} more` : k.length > 1 ? `${k.slice(0, -1).join(", ")} and ${k.at(-1)}` : k[0]!);
  const risk = kinds("risk"), warn = kinds("warn");
  if (risk.length) return `Needs action now: ${list(risk)}.`;
  if (warn.length) return `Nothing urgent. To plan for: ${list(warn)}.`;
  if (!app.stack.length && !app.people.length) return "Too little is recorded to say how it is doing.";
  return "No problems known.";
}
