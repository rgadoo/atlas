import { expect, it } from "vitest";
import { suggest, type Thing } from "./suggest";

const things: Thing[] = [
  { kind: "app", name: "Billing Hub", sub: "BHB", href: "/1", also: ["billing-hub"] },
  { kind: "app", name: "Operations Billing Bridge", sub: "OBB", href: "/2" },
  { kind: "person", name: "Priya Raman", sub: "Developer", href: "/3", also: ["P. Raman"] },
  { kind: "technology", name: "Node.js 20", sub: "Runtime", href: "/4" },
];
const names = (q: string) => suggest(things, q).map((t) => t.name);

it("puts the closest name first", () => {
  expect(names("billing")).toEqual(["Billing Hub", "Operations Billing Bridge"]);
  expect(names("priya")).toEqual(["Priya Raman"]);
  expect(names("node 20")).toEqual(["Node.js 20"]);
});
it("knows codes, repositories and other names", () => {
  expect(names("obb")).toEqual(["Operations Billing Bridge"]);
  expect(names("billing-hub")).toEqual(["Billing Hub"]);
  expect(names("p. raman")).toEqual(["Priya Raman"]);
});
it("reads a question as its real words", () => {
  expect(names("who runs billing?")).toEqual(["Billing Hub", "Operations Billing Bridge"]);
});
it("offers nothing for nothing, and only a few of each kind", () => {
  expect(names("  ")).toEqual([]);
  expect(suggest(Array.from({ length: 9 }, (_, i) => ({ ...things[0]!, name: `Billing ${i}` })), "billing")).toHaveLength(4);
});
