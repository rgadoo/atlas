import { describe, expect, it } from "vitest";
import {
  activity,
  activityStatus,
  addMonths,
  flags,
  rate,
  owningTeam,
  lastSupportDay,
  security,
  staffing,
  startOfDay,
  supportStatus,
  techCurrency,
  type Factors,
  type StackItem,
} from "./index";

const today = new Date("2026-12-09T12:00:00Z");
const d = (s: string) => new Date(`${s}T00:00:00Z`);

const item = (
  name: string,
  supportEnd: string | null,
  securityEnd: string | null,
  extra: Partial<StackItem> = {},
): StackItem => ({
  name,
  status: "current",
  supportEnd: supportEnd ? d(supportEnd) : null,
  securityEnd: securityEnd ? d(securityEnd) : null,
  supportNote: null,
  ...extra,
});

// Billing Hub, the worked example in the data model doc.
const billingHubStack: StackItem[] = [
  item(".NET 8", "2026-11-10", "2026-11-10"),
  item("EF Core 8", "2026-11-10", "2026-11-10"),
  item("SQL Server 2019", "2025-02-28", "2030-01-08"),
  item("Windows Server 2019", "2024-01-09", "2029-01-09"),
  item("AWS", null, null, { supportNote: "Cloud service" }),
  item("Razor Pages", null, null, { supportNote: "Ships with .NET" }),
  item(".NET 10", "2028-11-14", "2028-11-14", { status: "target" }),
];

describe("support status", () => {
  it("classifies each rule from the doc", () => {
    expect(supportStatus(item("a", "2026-11-10", "2026-11-10"), today)).toBe("ended");
    expect(supportStatus(item("b", "2027-01-12", "2027-01-12"), today)).toBe("cliff");
    expect(supportStatus(item("c", "2025-02-28", "2030-01-08"), today)).toBe("security_only");
    expect(supportStatus(item("d", "2028-01-11", "2032-01-13"), today)).toBe("full");
    expect(supportStatus(item("e", null, null, { supportNote: "Tied to Windows" }), today)).toBe("note");
    expect(supportStatus(item("f", null, null), today)).toBe("unknown");
  });

  it("treats a version in extended support that ends within 12 months as a cliff", () => {
    expect(supportStatus(item("x", "2022-01-11", "2027-01-12"), today)).toBe("cliff");
  });
});

describe("Billing Hub worked example", () => {
  it("tech currency = 20 (targets and undated items left out)", () => {
    expect(techCurrency(billingHubStack, today)).toBe(20);
  });

  it("security = 35", () => {
    expect(
      security({
        hasData: true,
        policyPassed: false,
        veryHighFlaws: 0,
        highFlaws: 3,
        criticalDependencyAlerts: 2,
        secretsExposed: 0,
      }),
    ).toBe(35);
  });

  it("activity = 78 from 94 commits", () => {
    expect(Math.round(activity({ lifecycle: "active", commits90d: 94 })!)).toBe(78);
  });

  it("staffing = 45", () => {
    expect(
      staffing({ developers: 3, openPositions: 1, hasArchitect: false, leadAppCount: 9 }),
    ).toBe(45);
  });

  it("score = 42, Critical", () => {
    const h = rate({
      tech: 20,
      security: 35,
      activity: activity({ lifecycle: "active", commits90d: 94 }),
      staffing: 45,
      knowledge: 30,
    });
    expect(h.score).toBe(42);
    expect(h.band).toBe("critical");
  });
});

describe("factor edge cases", () => {
  it("security has no score without data, and never goes below 0", () => {
    const none = { hasData: false, policyPassed: null, veryHighFlaws: 0, highFlaws: 0, criticalDependencyAlerts: 0, secretsExposed: 0 };
    expect(security(none)).toBeNull();
    expect(security({ ...none, hasData: true, policyPassed: false, veryHighFlaws: 9, secretsExposed: 1 })).toBe(0);
  });

  it("activity skips maintenance apps and caps at 100", () => {
    expect(activity({ lifecycle: "maintenance", commits90d: 5 })).toBeNull();
    expect(activity({ lifecycle: "active", commits90d: 400 })).toBe(100);
  });

  it("staffing is 0 with no developer and drops 40 for a single developer", () => {
    expect(staffing({ developers: 0, openPositions: 1, hasArchitect: true, leadAppCount: null })).toBe(0);
    expect(staffing({ developers: 1, openPositions: 0, hasArchitect: true, leadAppCount: 2 })).toBe(60);
  });

  it("a score needs an assessment and at least 3 factors; missing factors are skipped", () => {
    expect(rate({ tech: 90, security: 90, activity: 90, staffing: 90, knowledge: null }).band).toBe("not_assessed");
    expect(rate({ tech: null, security: null, activity: 90, staffing: null, knowledge: 80 }).score).toBeNull();
    expect(rate({ tech: 100, security: null, activity: null, staffing: 60, knowledge: 50 }).score).toBe(70);
  });

  it("bands: 70+ good, 50-69 watch, under 50 critical", () => {
    const at = (n: number) => rate({ tech: n, security: n, activity: n, staffing: n, knowledge: n }).band;
    expect(at(70)).toBe("good");
    expect(at(69)).toBe("watch");
    expect(at(50)).toBe("watch");
    expect(at(49)).toBe("critical");
  });
});

describe("activity status", () => {
  it("uses 30 and 180 days", () => {
    expect(activityStatus({ hasRepo: false, lastCommitAt: null }, today)).toBe("no_repo");
    expect(activityStatus({ hasRepo: true, lastCommitAt: d("2026-11-20") }, today)).toBe("active");
    expect(activityStatus({ hasRepo: true, lastCommitAt: d("2026-08-01") }, today)).toBe("slow");
    expect(activityStatus({ hasRepo: true, lastCommitAt: d("2026-01-01") }, today)).toBe("dormant");
    expect(activityStatus({ hasRepo: true, lastCommitAt: null }, today)).toBe("not_synced");
  });
});

describe("flags", () => {
  it("lists Billing Hub's flags", () => {
    const f = flags({ stack: billingHubStack, openPositions: 1, hasArchitect: false, developers: 3 }, today);
    expect(f.map((x) => x.label)).toEqual([
      ".NET 8 is outdated",
      "EF Core 8 is outdated",
      "1 open position",
      "No architect",
    ]);
  });
});

describe("owning team", () => {
  it("prefers the lead's team, then the most common", () => {
    expect(owningTeam([{ teamName: "Helix", isLead: false }, { teamName: "Ledger", isLead: true }])).toBe("Ledger");
    expect(owningTeam([{ teamName: "Helix", isLead: false }, { teamName: "Ledger", isLead: false }, { teamName: "Helix", isLead: false }])).toBe("Helix");
    expect(owningTeam([])).toBeNull();
  });
});

// ───────────────────── Edge cases found in review ─────────────────────

describe("support dates: edges", () => {
  it("the end date is the last supported day: ending today is not yet ended", () => {
    expect(supportStatus(item("today", "2026-12-09", null), today)).toBe("cliff");
    expect(supportStatus(item("yesterday", "2026-12-08", null), today)).toBe("ended");
    // Time of day doesn't matter.
    expect(supportStatus(item("today", "2026-12-09", null), new Date("2026-12-09T23:59:59Z"))).toBe("cliff");
  });

  it("exactly 12 months out is still a cliff; one day later is full support", () => {
    expect(supportStatus(item("a", "2027-12-09", null), today)).toBe("cliff");
    expect(supportStatus(item("b", "2027-12-10", null), today)).toBe("full");
  });

  it("uses the later date when security and support ends are entered the wrong way round", () => {
    const swapped = item("x", "2027-06-01", "2026-01-01");
    expect(lastSupportDay(swapped)).toEqual(d("2027-06-01"));
    expect(supportStatus(swapped, today)).toBe("cliff");
  });

  it("a security end date alone still counts", () => {
    expect(supportStatus(item("x", null, "2028-01-01"), today)).toBe("full");
  });

  it("addMonths clamps to the end of shorter months", () => {
    expect(addMonths(d("2028-02-29"), 12)).toEqual(d("2029-02-28"));
    expect(addMonths(d("2026-01-31"), 1)).toEqual(d("2026-02-28"));
    expect(addMonths(d("2026-03-15"), 12)).toEqual(d("2027-03-15"));
  });

  it("startOfDay drops the time, in the team's time zone", () => {
    expect(startOfDay(new Date("2026-12-09T18:30:00Z"), "UTC")).toEqual(d("2026-12-09"));
    // 00:30 UTC on Dec 10 is still the evening of Dec 9 in US Central time.
    expect(startOfDay(new Date("2026-12-10T00:30:00Z"), "America/Chicago")).toEqual(d("2026-12-09"));
    expect(startOfDay(new Date("2026-12-10T00:30:00Z"), "UTC")).toEqual(d("2026-12-10"));
  });
});

describe("factors: edges", () => {
  it("activity only scores apps in active development", () => {
    for (const lifecycle of ["planned", "maintenance", "retiring", "retired"])
      expect(activity({ lifecycle, commits90d: 50 })).toBeNull();
    expect(activity({ lifecycle: "active", commits90d: 0 })).toBe(0);
    expect(activity({ lifecycle: "active", commits90d: null })).toBeNull();
  });

  it("staffing is unknown, not zero, when nobody is recorded", () => {
    expect(staffing({ hasPeopleData: false, developers: 0, openPositions: 0, hasArchitect: false, leadAppCount: null })).toBeNull();
    expect(staffing({ hasPeopleData: true, developers: 0, openPositions: 1, hasArchitect: false, leadAppCount: null })).toBe(0);
  });

  it("a lead on exactly the overload limit is not penalised; one more is", () => {
    const base = { developers: 2, openPositions: 0, hasArchitect: true };
    expect(staffing({ ...base, leadAppCount: 5 })).toBe(100);
    expect(staffing({ ...base, leadAppCount: 6 })).toBe(80);
  });

  it("security floors at 0", () => {
    expect(security({ hasData: true, policyPassed: false, veryHighFlaws: 9, highFlaws: 9, criticalDependencyAlerts: 9, secretsExposed: 1 })).toBe(0);
  });
});

describe("rating: edges", () => {
  const f = (o: Partial<Factors>): Factors => ({ tech: null, security: null, activity: null, staffing: null, knowledge: null, ...o });

  it("rounds before banding: 69.5 is Good, 49.5 is Watch", () => {
    expect(rate(f({ knowledge: 69, tech: 70 , security: 69.5 })).band).toBe("good");
    expect(rate(f({ knowledge: 49, tech: 50, security: 49.5 })).band).toBe("watch");
  });

  it("is never good while something is failing, and says it was held", () => {
    const good = f({ knowledge: 90, tech: 90, security: 90 });
    expect(rate(good, true)).toMatchObject({ score: 69, band: "watch", held: true });
    expect(rate(good).held).toBeUndefined();
    expect(rate(f({ knowledge: 30, tech: 30, security: 30 }), true)).toMatchObject({ score: 30 });
  });

  it("does not call an app nobody scanned secure, or a quiet one unhealthy", () => {
    const none = { hasData: true, policyPassed: null, veryHighFlaws: 0, highFlaws: 0, criticalDependencyAlerts: 0, secretsExposed: 0 };
    expect(security(none)).toBeNull();
    expect(security({ ...none, criticalDependencyAlerts: 1 })).toBe(90);
    expect(activity({ lifecycle: "active", commits90d: 2 })).toBe(50);
  });

  it("ignores factors that are not finite numbers", () => {
    const h = rate(f({ knowledge: 80, tech: 100, security: Number.NaN, staffing: 60 }));
    expect(h.score).toBe(80);
  });

  it("missing people no longer makes up a third factor", () => {
    expect(rate(f({ knowledge: 80, tech: 100, staffing: null })).band).toBe("not_assessed");
  });
});

describe("flags and status: edges", () => {
  it("an app with nobody recorded gets one 'No people recorded' flag, not staffing flags", () => {
    const out = flags({ stack: [], openPositions: 0, hasArchitect: false, developers: 0, hasPeopleData: false }, today);
    expect(out.map((x) => x.key)).toEqual(["no-people"]);
  });

  it("a linked repo with no data yet is 'not synced', not dormant", () => {
    expect(activityStatus({ hasRepo: true, lastCommitAt: null }, today)).toBe("not_synced");
    expect(activityStatus({ hasRepo: true, lastCommitAt: d("2026-11-09") }, today)).toBe("active");
  });

  it("owning team breaks ties alphabetically and ignores developers with no team", () => {
    expect(owningTeam([{ teamName: "Zeta", isLead: false }, { teamName: "Alpha", isLead: false }, { teamName: null, isLead: false }])).toBe("Alpha");
    expect(owningTeam([{ teamName: null, isLead: true }, { teamName: "Beta", isLead: false }])).toBe("Beta");
    expect(owningTeam([])).toBeNull();
  });
});
