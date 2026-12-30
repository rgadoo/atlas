import { describe, expect, it } from "vitest";
import { ago, appHref, daysBetween, firstParam, plainParams, plural, primaryLink, repoName, repoRef, repoUrl } from "./format";
import { calendarDay } from "./scoring";

describe("format helpers", () => {
  it("counts calendar days, ignoring the time of day", () => {
    expect(daysBetween(new Date("2026-12-08T23:00:00Z"), new Date("2026-12-09T01:00:00Z"))).toBe(1);
    expect(daysBetween(new Date("2026-12-09T00:00:00Z"), new Date("2026-12-09T23:59:00Z"))).toBe(0);
    expect(daysBetween(new Date("2026-12-10T00:00:00Z"), new Date("2026-12-09T00:00:00Z"))).toBe(-1);
  });

  it("never shifts a stored date into another day when the team is west of UTC", () => {
    // 6:30pm Dec 9 in US Central time is 00:30 Dec 10 UTC; a support end date of Dec 9 is today, not yesterday.
    expect(calendarDay(new Date("2026-12-09T00:00:00Z"), "America/Chicago")).toEqual(new Date("2026-12-09T00:00:00Z"));
    expect(calendarDay(new Date("2026-12-10T00:30:00Z"), "America/Chicago")).toEqual(new Date("2026-12-09T00:00:00Z"));
  });

  it("pluralises", () => {
    expect(plural(1, "app")).toBe("1 app");
    expect(plural(0, "app")).toBe("0 apps");
    expect(plural(2, "technology", "technologies")).toBe("2 technologies");
  });

  it("encodes app codes in links", () => {
    expect(appHref("BHB")).toBe("/applications/BHB");
    expect(appHref("A&B 1", "/pulse")).toBe("/applications/A%26B%201/pulse");
  });

  it("takes the first of repeated search params", () => {
    expect(firstParam(["a", "b"])).toBe("a");
    expect(firstParam("x")).toBe("x");
    expect(firstParam(undefined)).toBeUndefined();
  });

  it("says how long ago", () => {
    const now = new Date("2026-12-09T12:00:00Z");
    expect(ago(new Date("2026-12-09T11:58:00Z"), now)).toBe("2 min ago");
    expect(ago(new Date("2026-12-09T09:00:00Z"), now)).toBe("3 h ago");
    expect(ago(new Date("2026-12-06T12:00:00Z"), now)).toBe("3d ago");
  });
});

describe("repository names", () => {
  it("reads a github.com address or org/repo as org/repo", () => {
    expect(repoRef("https://github.com/acme/billing-hub.git")).toBe("acme/billing-hub");
    expect(repoRef("http://www.github.com/acme/billing-hub/")).toBe("acme/billing-hub");
    expect(repoRef("github.com/acme/billing-hub")).toBe("acme/billing-hub");
    expect(repoRef("  acme/billing-hub ")).toBe("acme/billing-hub");
  });

  it("rejects anything that is not one repository", () => {
    for (const bad of ["billing-hub", "not a repo", "acme/billing/hub", "https://gitlab.com/acme/x", "acme/<script>", ""]) expect(repoRef(bad)).toBeNull();
  });

  it("adds the GitHub org to a bare name, and leaves it bare when the org is unknown", () => {
    expect(repoName("billing-hub", { org: "acme" })).toBe("acme/billing-hub");
    expect(repoName("billing-hub", {})).toBe("billing-hub");
    expect(repoName("billing-hub", null)).toBe("billing-hub");
    expect(repoName("https://github.com/acme/billing-hub", { org: "other" })).toBe("acme/billing-hub");
  });

  it("links to GitHub only when the full name is known", () => {
    expect(repoUrl("acme/billing-hub")).toBe("https://github.com/acme/billing-hub");
    expect(repoUrl("billing-hub")).toBeNull();
    expect(repoUrl("javascript:alert(1)/x")).toBeNull();
  });

  it("shows the primary link of a kind, else the most recently changed", () => {
    const l = (ref: string, isPrimary: boolean, day: number, status = "linked", linkKind = "repository") => ({ externalRef: ref, isPrimary, status, linkKind, updatedAt: new Date(Date.UTC(2026, 0, day)) });
    expect(primaryLink([l("a/old", false, 9), l("a/main", true, 1), l("a/new", false, 20)], "repository")?.externalRef).toBe("a/main");
    expect(primaryLink([l("a/old", false, 1), l("a/new", false, 20)], "repository")?.externalRef).toBe("a/new");
    expect(primaryLink([l("a/gone", true, 30, "rejected"), l("job", true, 1, "linked", "pipeline")], "repository")).toBeNull();
  });
});

describe("search params", () => {
  it("never repeats a notice, and drops what the database refuses", () => {
    expect(plainParams({ q: "hub", saved: "1", empty: "", list: ["a", "b"] })).toEqual({ q: "hub", list: "a" });
    expect(firstParam("a\u0000b")).toBe("ab");
  });
});
