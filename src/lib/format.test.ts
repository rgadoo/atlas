import { describe, expect, it } from "vitest";
import { ago, appHref, daysBetween, firstParam, plural } from "./format";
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
