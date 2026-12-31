import { describe, expect, it } from "vitest";
import { appsIn, coverOn, readDay } from "./cover";

const p = (role: string, id: string, isPrimary = false) => ({ role, name: id, personId: id, isPrimary, open: false });
const team = [p("support", "dana", true), p("support", "luis"), p("dev_manager", "uma", true), p("developer", "sam", true), p("developer", "riya"), p("business_owner", "alex", true)];
const on = (days: Record<string, boolean>) => { const c = coverOn(team, new Map(Object.entries(days))); return [c.state, c.first?.name, c.next?.name]; };

describe("who to call on a day", () => {
  it("is the usual person when no sheet covers the day", () => expect(on({})).toEqual(["usual", "dana", "luis"]));
  it("is whoever is working, in the usual order", () => {
    expect(on({ dana: false, luis: true, uma: true })).toEqual(["working", "luis", "uma"]);
    expect(on({ dana: true, luis: false, uma: false, sam: false, riya: false, alex: false })).toEqual(["working", "dana", undefined]);
    // Nobody else is known to be working, but the backup isn't on the sheet at all.
    expect(on({ dana: true })).toEqual(["working", "dana", "luis"]);
    expect(coverOn(team, new Map([["dana", true]])).check).toBe(true);
    expect(coverOn(team, new Map([["dana", true], ["uma", true]])).check).toBe(false);
  });
  it("reaches a developer before a business owner", () => expect(on({ dana: false, luis: false, uma: false, sam: false, riya: true, alex: true })).toEqual(["working", "riya", "alex"]));
  it("says so when it can't tell, or when nobody is working", () => {
    expect(on({ dana: false, luis: false })).toEqual(["unsure", "uma", "sam"]);
    expect(on({ someone: true })[0]).toBe("unsure");
    expect(on(Object.fromEntries(team.map((x) => [x.name, false])))[0]).toBe("nobody");
  });
  it("says so when nobody is named", () => expect(coverOn([], new Map([["x", true]])).state).toBe("empty"));
});

describe("applications in a message", () => {
  const apps = [{ code: "BHB", name: "Billing Hub" }, { code: "BHP", name: "Billing Hub Print" }, { code: "ALS", name: "Audit Log" }, { code: "IT", name: "Intake" }];
  const names = (t: string) => appsIn(t, apps).map((a) => a.code);
  it("finds names and codes, in order", () => expect(names("Urgent!! ALS is slow and billing-hub is down.")).toEqual(["ALS", "BHB"]));
  it("takes the longer name over the one inside it", () => {
    expect(names("Billing Hub Print is down")).toEqual(["BHP"]);
    expect(names("billing hub print and billing hub")).toEqual(["BHP", "BHB"]);
  });
  it("doesn't take a word for a code", () => {
    expect(names("it is also down")).toEqual([]);
    expect(names("bhb")).toEqual(["BHB"]);
  });
});

it("reads only real days", () => {
  expect(readDay("2026-12-25")?.toISOString().slice(0, 10)).toBe("2026-12-25");
  expect([readDay("2026-02-31"), readDay("x"), readDay(undefined)]).toEqual([null, null, null]);
});
