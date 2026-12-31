import { describe, expect, it } from "vitest";
import type { AppSummary } from "./portfolio";
import { uncovered } from "./contacts";
import { concerns, firstContact, stateOf, verdictOf } from "./attention";

const today = new Date("2026-12-30T12:00:00Z");
const app = (over: Partial<AppSummary> = {}) =>
  ({
    code: "AAA", name: "A", tier: 2, stack: [{ id: "t", name: ".NET 8", status: "current", supportEnd: new Date("2030-01-01"), securityEnd: null, supportNote: null, category: "runtime", family: ".NET" }],
    people: [{ role: "dev_manager", name: "Uma", personId: "u", open: false, isPrimary: false }], developers: 2, openPositions: 0, hasArchitect: true,
    security: { policy: null, findings: null, alerts: null, secrets: null }, health: { build: null, testsPassed: null, testsFailed: null, coverage: null }, ...over,
  }) as unknown as AppSummary;

describe("what needs attention", () => {
  it("says nothing about an app that is fine, or about what no tool has reported", () => expect(concerns(app(), today)).toEqual([]));
  it("lists a failed scan and build before a lone developer, and a gap last", () => {
    const a = app({ developers: 1, hasArchitect: false, security: { policy: "fail", findings: { high: 3 }, alerts: null, secrets: null }, health: { build: "failed", testsPassed: 10, testsFailed: 2, coverage: 12 } });
    expect(concerns(a, today).map((c) => c.kind)).toEqual(["Failed security scan", "Failing build", "One developer", "Failing tests", "Few tests", "No architect"]);
    expect(concerns(a, today)[0]!.text).toBe("Failed its last security scan, with 3 serious findings");
  });
  it("sums an app up in one sentence", () => {
    expect(stateOf(app(), today)).toBe("No problems known.");
    expect(stateOf(app({ developers: 1 }), today)).toBe("Nothing urgent. To plan for: one developer.");
    expect(stateOf(app({ health: { build: "failed", testsPassed: 1, testsFailed: 1, coverage: null } }), today)).toBe("Needs action now: failing build.");
    expect(verdictOf(app({ assessment: { assessedOn: new Date("2026-09-02"), knowledgeScore: 60, timeDecision: "eliminate" } }))).toBe("The last review, in Sep 2026, recommends retiring it.");
    expect(verdictOf(app())).toBeNull();
    expect(stateOf(app({ stack: [], people: [] }), today)).toBe("Too little is recorded to say how it is doing.");
  });
  it("says which roles hang on one person", () => {
    const p = (role: string, personId: string, isPrimary: boolean, over = {}) => ({ role, personId, name: personId, isPrimary, open: false, ...over });
    expect(uncovered([p("support", "a", true), p("support", "b", false), p("dev_manager", "c", true), p("custodian", "d", true), p("custodian", "e", false, { left: true })] as never)).toEqual(["dev_manager", "custodian"]);
  });
  it("names who to call", () => {
    expect(firstContact(app())!.name).toBe("Uma");
    expect(firstContact(app({ people: [] }))).toBeNull();
  });
});
