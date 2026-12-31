/**
 * Every fact Atlas holds about an app, described once. Filters, columns, grouping, search, export and
 * saved questions all read this list, so a fact added here (or as a field on screen) works in all of them.
 *
 * To add a built-in fact: add one entry to BUILT_IN. Return no values when Atlas doesn't know.
 */
import type { AppSummary } from "@/lib/portfolio";
import { lastSupportDay, supportStatus } from "@/lib/scoring";
import { appSupport, SUPPORT_BAND } from "@/lib/coverage";
import { CONCERNS, concerns, firstContact } from "@/lib/attention";
import { CONTACT_ROLES, isContactRole, pair, standIn, uncovered } from "@/lib/contacts";
import { ACTIVITY_LABEL } from "@/lib/format";
import { roleLabel, type Vocab } from "@/lib/vocab";
import { HAS_SOMETHING, NONE, type FactField, type FactKind, type FactRow } from "./query";
import type { FieldType } from "./values";

export interface CustomFieldInfo {
  id: string;
  key: string;
  label: string;
  help: string;
  groupName: string;
  type: FieldType;
  options: string[];
}
/** The key an added field has among all facts and in the change log. */
export const factKey = (key: string) => `x.${key}`;

/** What reading a fact may use besides the app itself. */
interface Around {
  today: Date;
  /** The names this installation gives its roles. */
  v: Vocab;
  /** Names of the apps and outside systems it exchanges data with, by app id. */
  connected: Map<string, string[]>;
  /** How many documents each app has. */
  documents: Map<string, number>;
}
interface BuiltIn {
  key: string;
  label: string | ((v: Vocab) => string);
  group: string;
  kind?: FactKind;
  order?: string[];
  read: (a: AppSummary, x: Around) => (string | null | undefined | false)[];
  /** True when having nothing to read means "None" for this app, not "Not known". */
  none?: (a: AppSummary, x: Around) => boolean;
}
/** Something was recorded that could have raised a concern. */
const looked = (a: AppSummary) => a.people.length > 0 || a.stack.length > 0 || !!a.health.build || !!a.security.policy;
const supportKnown = (a: AppSummary, x: Around) => appSupport(a, x.today).band !== "unknown";

const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const day = (d: Date | null | undefined) => d?.toISOString().slice(0, 10);
const tech = (a: AppSummary, ...categories: string[]) => a.stack.filter((s) => s.status === "current" && (!categories.length || categories.includes(s.category))).map((s) => s.name);
const inSupport = (a: AppSummary, today: Date, status: string) => a.stack.filter((s) => s.status === "current" && supportStatus(s, today) === status);
const BUILD: Record<string, string> = { success: "Passing", unstable: "Unstable", failed: "Failing" };
const count = (n: number | null | undefined) => (n === null || n === undefined ? null : String(n));
const SOURCING: Record<string, string> = { in_house: "In-house", vendor: "Vendor", saas: "SaaS" };
const role = (key: string): BuiltIn => ({
  key: `role.${key}`,
  label: (v) => roleLabel(v, key),
  group: "People",
  // A role with backups gives its main person here; the backups are a fact of their own.
  read: (a) => (isContactRole(key) ? [pair(a.people, key).main].filter((p) => p && !p.open) : a.people.filter((p) => p.role === key && !p.open)).map((p) => p!.name),
});
const backup = (key: string): BuiltIn => ({
  key: `backup.${key}`,
  label: (v) => `${roleLabel(v, key)} backup`,
  group: "People",
  read: (a) => pair(a.people, key).backups.filter((p) => !p.open).map((p) => p.name),
  none: (a) => !!pair(a.people, key).main,
});
/** Contact roles nobody can stand in for, and those nobody has at all. Silent while no contact is recorded. */
const gaps = (a: AppSummary, v: Vocab) => {
  if (!CONTACT_ROLES.some((r) => pair(a.people, r).main)) return [];
  const alone = uncovered(a.people);
  return CONTACT_ROLES.flatMap((r) => (alone.includes(r) ? [roleLabel(v, r)] : pair(a.people, r).main ? [] : [`${roleLabel(v, r)} (nobody named)`]));
};
const email = (key: string): BuiltIn => ({ key: `email.${key}`, label: (v) => `${roleLabel(v, key)} email`, group: "Emails and phones", read: (a) => [pair(a.people, key).main?.email] });

export const BUILT_IN: BuiltIn[] = [
  { key: "area", label: (v) => v.businessArea, group: "Basics", read: (a) => [a.area.name] },
  { key: "tier", label: "Importance (1 is most critical)", group: "Basics", order: ["1", "2", "3", "4", "5"], read: (a) => [a.tier === null ? null : String(a.tier)] },
  { key: "lifecycle", label: "Lifecycle", group: "Basics", order: ["Planned", "Active", "Maintenance", "Retiring", "Retired"], read: (a) => [title(a.lifecycle)] },
  { key: "sourcing", label: "Built by", group: "Basics", read: (a) => [SOURCING[a.sourcing] ?? a.sourcing] },
  { key: "data", label: "Data it holds", group: "Basics", read: (a) => a.dataTags },
  { key: "attention", label: "Needs attention", group: "Basics", order: [...CONCERNS], read: (a, x) => concerns(a, x.today).filter((c) => c.tone !== "info").map((c) => c.kind), none: looked },
  { key: "description", label: "Description", group: "Basics", kind: "long", read: (a) => [a.description] },
  { key: "catalog_id", label: "Catalog ID", group: "Basics", read: (a) => [a.catalogId] },
  { key: "parent", label: "Part of", group: "Basics", read: (a) => [a.parent?.name] },
  ...CONTACT_ROLES.flatMap((r) => [role(r), backup(r)]),
  ...["principal_architect", "developer", "dba", "analyst", "other"].map(role),
  { key: "lead", label: "Lead developer", group: "People", read: (a) => [a.lead?.name] },
  { key: "contact", label: "Who to call first", group: "People", read: (a) => [firstContact(a)?.name] },
  { key: "stand_in", label: "Who to call if they are away", group: "People", read: (a) => (standIn(a.people)?.backups ?? []).map((p) => p.name), none: (a) => !!firstContact(a) },
  { key: "no_backup", label: "Missing backups", group: "People", read: (a, x) => gaps(a, x.v), none: (a) => CONTACT_ROLES.some((r) => pair(a.people, r).main) },
  { key: "contact_email", label: "Email of who to call first", group: "Emails and phones", read: (a) => [firstContact(a)?.email] },
  { key: "contact_phone", label: "Phone of who to call first", group: "Emails and phones", read: (a) => [firstContact(a)?.phone] },
  { key: "stand_in_phone", label: "Phone of who to call if they are away", group: "Emails and phones", read: (a) => [standIn(a.people)?.backups[0]?.phone] },
  ...CONTACT_ROLES.map(email),
  { key: "team", label: "Team", group: "People", read: (a) => [a.team] },
  { key: "developers", label: "Number of developers", group: "People", kind: "number", read: (a) => [a.people.length > 0 && String(a.developers)] },
  { key: "open", label: "Open positions", group: "People", kind: "number", read: (a) => [a.people.length > 0 && String(a.openPositions)] },
  { key: "tech", label: "Technology", group: "Technology", read: (a) => tech(a) },
  { key: "runtime", label: "Runtime", group: "Technology", read: (a) => tech(a, "runtime") },
  { key: "database", label: "Database", group: "Technology", read: (a) => tech(a, "database") },
  { key: "hosting", label: "Hosting", group: "Technology", read: (a) => tech(a, "hosting") },
  {
    key: "support",
    label: "Software",
    group: "Technology",
    order: ["ended", "soon", "ok"].map((b) => SUPPORT_BAND[b as "ended"].label),
    read: (a, x) => {
      const { band } = appSupport(a, x.today);
      return [band !== "unknown" && SUPPORT_BAND[band].label];
    },
  },
  { key: "support_end", label: "Security fixes end", group: "Technology", kind: "date", read: (a, x) => [day(appSupport(a, x.today).date)] },
  { key: "expired", label: "What is outdated", group: "Technology", read: (a, x) => inSupport(a, x.today, "ended").map((s) => s.name), none: supportKnown },
  { key: "expiring", label: "What is outdated within a year", group: "Technology", read: (a, x) => inSupport(a, x.today, "cliff").map((s) => s.name), none: supportKnown },
  { key: "expiring_on", label: "Next date fixes end", group: "Technology", kind: "date", read: (a, x) => [day(inSupport(a, x.today, "cliff").map((s) => lastSupportDay(s)!).sort((p, q) => p.getTime() - q.getTime())[0])] },
  { key: "stack_text", label: "Technology as written in the spreadsheet", group: "Technology", kind: "long", read: (a) => [a.stackText] },
  { key: "target", label: "Moving to", group: "Technology", read: (a) => a.stack.filter((s) => s.status === "target").map((s) => s.name), none: (a) => a.stack.length > 0 },
  { key: "connected", label: "Connected to", group: "Technology", read: (a, x) => x.connected.get(a.id) ?? [] },
  { key: "repository", label: "Repository", group: "Code and health", read: (a) => [a.links.repository && "Linked"] },
  { key: "repository_name", label: "Repository name", group: "Code and health", read: (a) => [a.refs.repository] },
  { key: "repository_url", label: "Repository link", group: "Code and health", kind: "link", read: (a) => [a.refs.repositoryUrl ?? a.refs.repository] },
  { key: "pipeline_url", label: "Build job link", group: "Code and health", kind: "link", read: (a) => [a.refs.pipelineUrl ?? a.refs.pipeline] },
  { key: "pipeline", label: "Build pipeline", group: "Code and health", read: (a) => [a.refs.pipeline] },
  { key: "build", label: "Latest build", group: "Code and health", order: ["Failing", "Unstable", "Passing"], read: (a) => [a.health.build && (BUILD[a.health.build] ?? title(a.health.build))] },
  { key: "tests_failed", label: "Failed tests", group: "Code and health", kind: "number", read: (a) => [count(a.health.testsFailed)] },
  { key: "coverage", label: "Test coverage (%)", group: "Code and health", kind: "number", read: (a) => [count(a.health.coverage)] },
  { key: "alerts", label: "Critical library alerts", group: "Code and health", kind: "number", read: (a) => [a.security.alerts && count(a.security.alerts.critical ?? 0)] },
  { key: "activity", label: "Code activity", group: "Code and health", order: ["Active", "Slow", "Dormant"], read: (a) => [["active", "slow", "dormant"].includes(a.activity.status) && ACTIVITY_LABEL[a.activity.status]] },
  { key: "last_commit", label: "Last code change", group: "Code and health", kind: "date", read: (a) => [day(a.activity.lastCommitAt)] },
  { key: "scan", label: "Security scan result", group: "Code and health", read: (a) => [a.security.policy && title(a.security.policy.replace(/_/g, " "))] },
  { key: "score", label: "Health score", group: "Code and health", kind: "number", read: (a) => [a.rating.score === null ? null : String(a.rating.score)] },
  { key: "assessed", label: "Last assessed", group: "Code and health", kind: "date", read: (a) => [day(a.assessment?.assessedOn)] },
  { key: "documents", label: "Documents", group: "Code and health", kind: "number", read: (a, x) => [String(x.documents.get(a.id) ?? 0)] },
];

const KIND: Record<FieldType, FactKind> = { text: "text", long_text: "long", choice: "text", yes_no: "text", number: "number", date: "date", link: "link" };

export function factFields(v: Vocab, custom: readonly CustomFieldInfo[]): FactField[] {
  return [
    ...BUILT_IN.map((f) => ({ key: f.key, label: typeof f.label === "string" ? f.label : f.label(v), group: f.group, kind: f.kind ?? ("text" as const), order: f.order })),
    ...custom.map((f) => ({ key: factKey(f.key), label: f.label, group: f.groupName, kind: KIND[f.type], help: f.help || undefined, order: f.type === "choice" ? f.options : f.type === "yes_no" ? ["Yes", "No"] : undefined })),
  ];
}

export function factRow(a: AppSummary, around: Around): FactRow {
  const values: Record<string, string[]> = {};
  for (const f of BUILT_IN) {
    const got = [...new Set(f.read(a, around).filter((x): x is string => !!x))];
    if (got.length) values[f.key] = got;
    else if (f.none?.(a, around)) values[f.key] = [NONE];
  }
  for (const [key, fact] of Object.entries(a.facts)) values[factKey(key)] = [fact.value];
  return { id: a.id, code: a.code, name: a.name, values };
}

/** Questions Atlas can answer from day one, before anyone saves their own. */
export const STARTERS: { name: string; description: string; query: string }[] = [
  { name: "Who looks after what", description: "Owners, support and the backup of each, for every app", query: "cols=area,role.support,backup.support,role.dev_manager,backup.dev_manager,role.business_owner,backup.business_owner" },
  { name: "Where the code is and how it is built", description: "Repository, build job and hosting of every app, ready to open", query: "cols=area,repository_url,pipeline_url,hosting" },
  { name: "What each business area runs on", description: "Technology and databases, area by area", query: "group=area&cols=runtime,database,hosting,tech" },
  { name: "Phone list", description: "Who to call first about each app, and who if they are away", query: "cols=contact,contact_phone,stand_in,stand_in_phone,tier&sort=tier" },
  { name: "Most critical applications with no backup to call", description: "When the person to call first is away, nobody is named to stand in", query: "f=tier~is~1&f=stand_in~is~None&cols=area,contact,contact_phone,no_backup" },
  { name: "Missing at least one backup", description: "An owner, support person or custodian with nobody to stand in, or nobody in the role at all", query: `f=no_backup~${HAS_SOMETHING}&cols=tier,no_backup,area,contact,contact_phone&sort=tier` },
  { name: "Most critical applications that rely on one developer", description: "One person who knows the code", query: "f=tier~is~1&f=developers~is~1&cols=area,role.dev_manager,role.developer,open" },
  { name: "Nobody named for support", description: "Gaps to fill first", query: "f=role.support~empty&cols=area,tier,role.dev_manager,role.business_owner,contact&sort=tier" },
  { name: "Running on outdated software", description: "The maker no longer fixes its security holes", query: "f=support~is~Outdated%20software&cols=area,tier,role.dev_manager,expired,support_end,target&sort=tier" },
  { name: "Outdated within a year", description: "Upgrades to plan now, soonest first", query: `f=expiring~${HAS_SOMETHING}&cols=area,tier,role.dev_manager,expiring,expiring_on,target&sort=expiring_on` },
  { name: "Failing a security check", description: "A failed scan, a password in the code or a known hole in a library", query: "f=attention~is~Failed%20security%20scan%7CExposed%20secret%7CCritical%20security%20alert&cols=tier,attention,scan,alerts,role.dev_manager&sort=tier" },
  { name: "Most critical applications at risk from staffing or old software", description: "One developer, an open position, or software that is or soon will be outdated", query: "f=tier~is~1&f=attention~is~One%20developer%7COpen%20position%7COutdated%20software%7CSoftware%20outdated%20soon&cols=attention,expired,expiring,developers,open,contact" },
  { name: "Latest build failing or unstable", description: "What the build tool last reported, with failed tests", query: "f=build~is~Failing%7CUnstable&cols=tier,build,tests_failed,coverage,role.dev_manager&sort=build" },
  { name: "Little automatic testing", description: "Tests check less than 40% of the code", query: "f=coverage~max~39.9&cols=tier,coverage,tests_failed,build,role.dev_manager&sort=coverage" },
  { name: "Holding sensitive data", description: "Every app with a kind of data recorded", query: "f=data~filled&cols=area,tier,data,role.business_owner,role.custodian,hosting" },
  { name: "Which databases we run", description: "Apps grouped by database", query: "group=database&cols=area,tier,role.dev_manager,role.dba" },
  { name: "Critical applications, by technology owner", description: "The two most important levels, under each of them", query: "f=tier~is~1%7C2&group=role.dev_manager&cols=area,tier,role.business_owner,support" },
];
