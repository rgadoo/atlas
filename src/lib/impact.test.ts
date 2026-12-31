import { describe, expect, it } from "vitest";
import { cutOff, impact, isLive } from "./impact";

const f = (from: string, to: string) => ({ from, to, how: "File" });
describe("impact", () => {
  it("follows data onward, nearest first, and stops at circles", () => {
    const flows = [f("A", "B"), f("B", "C"), f("C", "A"), f("A", "D"), f("X", "A")];
    expect(impact(flows, "A").map((x) => [x.key, x.steps, x.via])).toEqual([["B", 1, "A"], ["D", 1, "A"], ["C", 2, "B"]]);
    expect(impact(flows, "D")).toEqual([]);
  });
  it("also names whoever can no longer send to it, once each", () => {
    expect(cutOff([f("X", "A"), f("X", "A"), f("A", "B"), f("A", "A")], "A").map((x) => x.key)).toEqual(["X"]);
    expect(cutOff([{ from: "X", to: "A", how: "API, real time" }, { from: "X", to: "A", how: "File, nightly" }], "A")[0]!.how).toBe("API, real time");
    expect([{ how: "REST API, real time" }, { how: "File, nightly" }].map(isLive)).toEqual([true, false]);
  });
});
