import { describe, expect, it } from "vitest";
import { appSupport } from "./coverage";
import type { StackEntry } from "./portfolio";

const today = new Date("2026-12-09T12:00:00Z");
const d = (s: string) => new Date(`${s}T00:00:00Z`);

const tech = (name: string, supportEnd: string | null, securityEnd: string | null, extra: Partial<StackEntry> = {}): StackEntry => ({
  id: name,
  family: name,
  category: "runtime",
  name,
  status: "current",
  supportEnd: supportEnd ? d(supportEnd) : null,
  securityEnd: securityEnd ? d(securityEnd) : null,
  supportNote: null,
  ...extra,
});

const band = (...stack: StackEntry[]) => appSupport({ stack }, today);

describe("support band per app", () => {
  it("is out of support when any current part has ended, naming that part", () => {
    expect(band(tech(".NET 8", "2026-11-10", "2026-11-10"), tech("PostgreSQL 17", "2029-11-08", null))).toMatchObject({ band: "ended", detail: ".NET 8" });
  });

  it("ends within a year only when patches really stop within a year", () => {
    expect(band(tech("Node 22", "2027-04-30", null))).toMatchObject({ band: "soon", detail: "Node 22" });
    // Extended support that itself ends within the year is still a cliff.
    expect(band(tech("Java 11", "2022-01-11", "2027-01-12"))).toMatchObject({ band: "soon" });
  });

  it("counts long security-only support as supported, not as ending soon", () => {
    // SQL Server 2019: mainstream support ended 2025, security fixes until 2030.
    expect(band(tech("SQL Server 2019", "2025-02-28", "2030-01-08"))).toEqual({ band: "ok", detail: null, date: d("2030-01-08") });
  });

  it("isn't called supported while one part still needs confirming with its vendor", () => {
    expect(band(tech("PostgreSQL 17", "2029-11-08", null), tech("Oracle 19c", null, null))).toEqual({ band: "unknown", detail: null, date: d("2029-11-08") });
    // A cloud service with a note has nothing to confirm.
    expect(band(tech("PostgreSQL 17", "2029-11-08", null), tech("AWS", null, null, { supportNote: "Cloud service" })).band).toBe("ok");
  });

  it("names the soonest cliff when several parts are ending", () => {
    expect(band(tech("A", "2027-09-01", null), tech("B", "2027-02-01", null))).toMatchObject({ band: "soon", detail: "B", date: d("2027-02-01") });
  });

  it("says dates are unknown when no part has a date, even with notes", () => {
    expect(band(tech("AWS", null, null, { supportNote: "Cloud service" }), tech("Custom lib", null, null)).band).toBe("unknown");
    expect(band().band).toBe("unknown");
  });

  it("ignores planned upgrade targets", () => {
    expect(band(tech(".NET 10", "2026-01-01", null, { status: "target" }), tech("PostgreSQL 17", "2029-11-08", null)).band).toBe("ok");
  });
});
