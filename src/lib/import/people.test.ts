import { describe, expect, it } from "vitest";
import { headerDay, peopleTabs, planPeople, readWorking, type Known } from "./people";

const today = new Date("2026-12-15T00:00:00Z");
const iso = (h: string) => headerDay(h, today)?.toISOString().slice(0, 10) ?? null;
const known: Known[] = [
  { id: "oscar", name: "Oscar Lindon", email: null, phone: null, aliases: [] },
  { id: "uma", name: "Uma Patel", email: "uma@example.org", phone: "555-0100", aliases: ["U. Patel"] },
  { id: "sam", name: "Sam Ortiz", email: null, phone: null, aliases: [] },
];
const plan = (sheets: [string, string[][]][], answers = {}) => planPeople(peopleTabs(sheets.map(([name, rows]) => ({ name, rows })), today), known, answers);

describe("a sheet with one row per person", () => {
  it("reads dates in headers, taking the nearest year", () => {
    expect(["Working 12/21 Yes/ No", "Thu 24-Dec", "January 1", "1/4", "2027-01-15", "12/24/2026", "25/12"].map(iso)).toEqual(["2026-12-21", "2026-12-24", "2027-01-01", "2027-01-04", "2027-01-15", "2026-12-24", "2026-12-25"]);
    expect(["Reports To Name", "24/7 support", "Notes", "13/45"].map(iso)).toEqual([null, null, null, null]);
  });
  it("tells working from not working, and says when it can't", () => {
    expect(["YES", "yes ", "Y", "remote", "On call"].map(readWorking)).toEqual([true, true, true, true, true]);
    expect(["no", "NO", "PTO", "On leave", "Not working", "off"].map(readWorking)).toEqual([false, false, false, false, false, false]);
    expect(["On vacation", "On PTO", "on sick leave", "Annual leave", "On holiday", "✗"].map(readWorking)).toEqual(Array(6).fill(false));
    expect(["✓", "✔️", "on", "On-call", "In the office", "1"].map(readWorking)).toEqual(Array(6).fill(true));
    expect(["Yes, PTO after lunch", "Yes/No", "Y/N", "not on leave", "on 12/24 only"].map(readWorking)).toEqual(Array(5).fill("unclear"));
    expect(["", "NA", "maybe"].map(readWorking)).toEqual([null, null, "unclear"]);
  });
  it("reads every tab, turns names round, and leaves strangers out", () => {
    const got = plan([
      ["Christmas", [["Holiday cover"], ["Name", "Reports To Name", "Working 12/24 Yes/ No", "Working 12/26"], ["Lindon,Oscar W", "Pat Lee", "Yes", "no"], ["Patel,Uma", "Pat Lee", "NO", ""], ["Stranger,Ann", "Pat Lee", "Yes", "Yes"]]],
      ["New Year", [["Name", "Working 1/1"], ["Lindon,Oscar W", "Yes"], ["Patel,Uma", "maybe"]]],
    ]);
    expect(got.changes).toEqual([
      { id: "oscar", name: "Oscar Lindon", days: [{ day: "2026-12-24", working: true }, { day: "2026-12-26", working: false }, { day: "2027-01-01", working: true }] },
      { id: "uma", name: "Uma Patel", days: [{ day: "2026-12-24", working: false }] },
    ]);
    expect(got.strangers).toEqual(["Ann Stranger"]);
    expect(got.notes).toEqual(["“maybe” (once) doesn't say yes or no, so it was left out."]);
  });
  it("fills phones and emails only where empty", () => {
    const got = plan([["Staff", [["Last name", "First name", "Work phone", "Email", "Manager email"], ["Ortiz", "Sam", "555-0111", "sam@example.org", "x@example.org"], ["Patel", "Uma", "555-0999", "uma@example.org", ""]]]]);
    expect(got.changes).toEqual([{ id: "sam", name: "Sam Ortiz", days: [], email: "sam@example.org", phone: "555-0111" }]);
    expect(got.notes[0]).toContain("Atlas's was kept");
  });
  it("asks about a name that is only close, and follows the answer", () => {
    const rows: [string, string[][]][] = [["Staff", [["Name", "Phone"], ["Sam Ortis", "555-0111"]]]];
    const asked = plan(rows);
    expect(asked.changes).toEqual([]);
    expect(asked.questions[0]).toMatchObject({ raw: "Sam Ortis", maybe: [{ id: "sam" }], answer: null });
    expect(plan(rows, { "sam ortis": "same:sam" }).changes[0]?.phone).toBe("555-0111");
    expect(plan(rows, { "sam ortis": "skip" }).changes).toEqual([]);
  });
  it("asks when two people in the sheet could be the one Atlas knows", () => {
    const rows: [string, string[][]][] = [["Holiday", [["Name", "12/24"], ["Oscar Lindon", "no"], ["Oscar B Lindon", "yes"]]]];
    const got = plan(rows);
    expect(got.changes).toEqual([{ id: "oscar", name: "Oscar Lindon", days: [{ day: "2026-12-24", working: false }] }]);
    expect(got.questions).toMatchObject([{ raw: "Oscar B Lindon", maybe: [{ id: "oscar" }] }]);
    expect(plan(rows, { [got.questions[0]!.key]: "skip" }).changes).toEqual(got.changes);
  });
  it("leaves out an email that somebody no longer here still has", () => {
    const tabs = peopleTabs([{ name: "Staff", rows: [["Name", "Email"], ["Sam Ortiz", "Sam@example.org"]] }], today);
    const got = planPeople(tabs, known, {}, ["sam@example.org"]);
    expect([got.changes, got.notes.length]).toEqual([[], 1]);
  });
  it("leaves sheets about applications alone", () => {
    expect(peopleTabs([{ name: "a", rows: [["App name", "Name", "Phone"], ["Billing Hub", "Sam", "1"]] }, { name: "b", rows: [["Name", "Description"], ["Billing Hub", "Bills"]] }], today)).toEqual([]);
  });
});
