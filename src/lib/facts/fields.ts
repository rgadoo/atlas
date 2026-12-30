/**
 * Every fact Atlas holds about an app, described once. Filters, columns, grouping, search, export and
 * saved questions all read this list, so a fact added here (or as a field on screen) works in all of them.
 *
 * To add a built-in fact: add one entry to BUILT_IN. Return no values when Atlas doesn't know.
 */
import type { AppSummary } from "@/lib/portfolio";
import { appSupport, SUPPORT_BAND } from "@/lib/coverage";
import { ACTIVITY_LABEL } from "@/lib/format";
import { roleLabel, type Vocab } from "@/lib/vocab";
import type { FactField, FactKind, FactRow } from "./query";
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
}

const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const day = (d: Date | null | undefined) => d?.toISOString().slice(0, 10);
const tech = (a: AppSummary, ...categories: string[]) => a.stack.filter((s) => s.status === "current" && (!categories.length || categories.includes(s.category))).map((s) => s.name);
const SOURCING: Record<string, string> = { in_house: "In-house", vendor: "Vendor", saas: "SaaS" };
const role = (key: string): BuiltIn => ({
  key: `role.${key}`,
  label: (v) => roleLabel(v, key),
  group: "People",
  read: (a) => a.people.filter((p) => p.role === key && !p.open).map((p) => p.name),
});

export const BUILT_IN: BuiltIn[] = [
  { key: "area", label: (v) => v.businessArea, group: "Basics", read: (a) => [a.area.name] },
  { key: "tier", label: "Tier", group: "Basics", order: ["1", "2", "3", "4", "5"], read: (a) => [a.tier === null ? null : String(a.tier)] },
  { key: "lifecycle", label: "Lifecycle", group: "Basics", order: ["Planned", "Active", "Maintenance", "Retiring", "Retired"], read: (a) => [title(a.lifecycle)] },
  { key: "sourcing", label: "Built by", group: "Basics", read: (a) => [SOURCING[a.sourcing] ?? a.sourcing] },
  { key: "data", label: "Data it holds", group: "Basics", read: (a) => a.dataTags },
  { key: "description", label: "Description", group: "Basics", kind: "long", read: (a) => [a.description] },
  ...["business_owner", "dev_manager", "principal_architect", "developer", "dba", "analyst", "other"].map(role),
  { key: "team", label: "Team", group: "People", read: (a) => [a.team] },
  { key: "developers", label: "Number of developers", group: "People", kind: "number", read: (a) => [a.people.length > 0 && String(a.developers)] },
  { key: "open", label: "Open positions", group: "People", kind: "number", read: (a) => [a.people.length > 0 && String(a.openPositions)] },
  { key: "tech", label: "Technology", group: "Technology", read: (a) => tech(a) },
  { key: "runtime", label: "Runtime", group: "Technology", read: (a) => tech(a, "runtime") },
  { key: "database", label: "Database", group: "Technology", read: (a) => tech(a, "database") },
  { key: "hosting", label: "Hosting", group: "Technology", read: (a) => tech(a, "hosting") },
  {
    key: "support",
    label: "Vendor support",
    group: "Technology",
    order: ["ended", "soon", "ok"].map((b) => SUPPORT_BAND[b as "ended"].label),
    read: (a, x) => {
      const { band } = appSupport(a, x.today);
      return [band !== "unknown" && SUPPORT_BAND[band].label];
    },
  },
  { key: "support_end", label: "Support ends", group: "Technology", kind: "date", read: (a, x) => [day(appSupport(a, x.today).date)] },
  { key: "target", label: "Moving to", group: "Technology", read: (a) => a.stack.filter((s) => s.status === "target").map((s) => s.name) },
  { key: "connected", label: "Connected to", group: "Technology", read: (a, x) => x.connected.get(a.id) ?? [] },
  { key: "repository", label: "Repository", group: "Code and health", read: (a) => [a.links.repository && "Linked"] },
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
  }
  for (const [key, fact] of Object.entries(a.facts)) values[factKey(key)] = [fact.value];
  return { id: a.id, code: a.code, name: a.name, values };
}

/** Questions Atlas can answer from day one, before anyone saves their own. */
export const STARTERS: { name: string; description: string; query: string }[] = [
  { name: "Who looks after what", description: "Owner, manager, architect and developers for every app", query: "cols=area,role.business_owner,role.dev_manager,role.principal_architect,role.developer" },
  { name: "Critical apps that rely on one developer", description: "Tier 1 with a single person who knows the code", query: "f=tier~is~1&f=developers~is~1&cols=area,role.dev_manager,role.developer,open" },
  { name: "Running on something out of support", description: "The vendor no longer fixes security problems", query: "f=support~is~Out%20of%20support&cols=area,tier,role.dev_manager,tech,support_end,target&sort=tier" },
  { name: "Losing support within a year", description: "Upgrades to plan now", query: "f=support~is~Ends%20within%20a%20year&cols=area,tier,role.dev_manager,tech,support_end,target&sort=support_end" },
  { name: "Holding sensitive data", description: "Every app with a kind of data recorded", query: "f=data~filled&cols=area,tier,data,role.business_owner,role.dev_manager,hosting" },
  { name: "Which databases we run", description: "Apps grouped by database", query: "group=database&cols=area,tier,role.dev_manager,role.dba" },
  { name: "Most critical apps, by manager", description: "Tier 1 and 2 under each manager", query: "f=tier~is~1%7C2&group=role.dev_manager&cols=area,tier,role.business_owner,support" },
  { name: "Nobody named as manager", description: "Gaps to fill first", query: "f=role.dev_manager~empty&cols=area,tier,role.business_owner,role.developer" },
];
