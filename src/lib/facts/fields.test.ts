import { describe, expect, it } from "vitest";
import type { AppSummary } from "@/lib/portfolio";
import { DEFAULT_VOCAB } from "@/lib/vocab";
import { BUILT_IN, factFields, factRow, STARTERS, type CustomFieldInfo } from "./fields";
import { ask, fromQuery, unanswered } from "./query";

const custom: CustomFieldInfo[] = [{ id: "1", key: "mfa", label: "MFA", help: "", groupName: "Security", type: "yes_no", options: [] }];
const fields = factFields(DEFAULT_VOCAB, custom);

/** An app nobody has filled in: only what the database insists on. */
const bare = (over: Partial<AppSummary> = {}) =>
  ({
    id: "a", code: "EXD", name: "Expense Desk", description: "", tier: null, lifecycle: "active", sourcing: "in_house", dataTags: [], team: null,
    area: { name: "Finance", code: "FIN", color: "#000" }, people: [], developers: 0, openPositions: 0, stack: [], links: {}, refs: { repository: null, pipeline: null }, health: { build: null, testsPassed: null, testsFailed: null, coverage: null }, facts: {}, assessment: null,
    activity: { status: "unknown", lastCommitAt: null }, security: { policy: null }, rating: { score: null, band: "not_assessed", factors: [] }, ...over,
  }) as unknown as AppSummary;
const around = { v: DEFAULT_VOCAB, today: new Date("2026-12-30T00:00:00Z"), connected: new Map<string, string[]>(), documents: new Map<string, number>() };

describe("the list of facts", () => {
  it("has one entry per key", () => {
    const keys = fields.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain("x.mfa");
    expect(fields.every((f) => f.label && f.group)).toBe(true);
  });

  it("leaves out what isn't known instead of guessing", () => {
    expect(factRow(bare(), around).values).toEqual({ area: ["Finance"], lifecycle: ["Active"], sourcing: ["In-house"], documents: ["0"] });
  });

  it("counts people only once some are recorded, and never lists an open position as a person", () => {
    const people = [{ role: "developer", name: "Sam Ortiz", open: false }, { role: "developer", name: "Developer", open: true }];
    const v = factRow(bare({ people, developers: 1, openPositions: 1 } as unknown as Partial<AppSummary>), around).values;
    expect([v["role.developer"], v.developers, v.open]).toEqual([["Sam Ortiz"], ["1"], ["1"]]);
  });

  it("gives a link to the code and the build, or just the name when the address isn't known", () => {
    const read = (refs: object) => { const v = factRow(bare({ refs } as unknown as Partial<AppSummary>), around).values; return [v.repository_url, v.pipeline_url]; };
    expect(read({ repository: "org/billing", pipeline: "billing/main", repositoryUrl: "https://github.com/org/billing", pipelineUrl: null })).toEqual([["https://github.com/org/billing"], ["billing/main"]]);
    expect(read({ repository: null, pipeline: null })).toEqual([undefined, undefined]);
  });

  it("splits technology by kind, and by now and next", () => {
    const stack = [
      { name: "PostgreSQL 16", category: "database", status: "current" },
      { name: "PostgreSQL 17", category: "database", status: "target" },
      { name: "Node 22", category: "runtime", status: "current" },
    ].map((s) => ({ supportEnds: null, securityEnds: null, eolDate: null, ...s }));
    const v = factRow(bare({ stack } as unknown as Partial<AppSummary>), around).values;
    expect([v.database, v.runtime, v.target]).toEqual([["PostgreSQL 16"], ["Node 22"], ["PostgreSQL 17"]]);
  });

  it("says None where it looked and found nothing, and Not known where nobody looked", () => {
    const stack = [{ name: "PostgreSQL 16", category: "database", status: "current", supportEnd: new Date("2030-01-01"), securityEnd: null, supportNote: null }];
    const known = factRow(bare({ id: "k", stack, people: [{ role: "dev_manager", name: "Uma", open: false }], developers: 2, hasArchitect: true } as unknown as Partial<AppSummary>), around);
    expect([known.values.expired, known.values.expiring, known.values.attention]).toEqual([["None"], ["None"], ["None"]]);
    const q = (s: string) => fromQuery(new URLSearchParams(s), fields).question;
    const rows = [known, factRow(bare(), around)];
    expect(ask(rows, fields, q("f=expired~not~None%7C")).rows).toEqual([]);
    expect(ask(rows, fields, q("f=expired~empty")).rows).toHaveLength(1);
    expect(unanswered(rows, fields, q("f=coverage~max~40")).map((u) => [u.field.key, u.count])).toEqual([["coverage", 2]]);
  });

  it("carries added answers under their own key", () => {
    const facts = { mfa: { value: "Yes", source: "Call", asOf: new Date() } };
    expect(factRow(bare({ facts } as unknown as Partial<AppSummary>), around).values["x.mfa"]).toEqual(["Yes"]);
  });

  it("only offers ready-made questions that Atlas can answer", () => {
    for (const s of STARTERS) expect(fromQuery(new URLSearchParams(s.query), fields).dropped, s.name).toEqual([]);
    expect(BUILT_IN.length).toBeGreaterThan(20);
  });
});
