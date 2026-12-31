import { expect, it } from "vitest";
import { gaps } from "./gaps";
import type { AppSummary } from "./portfolio";
import { DEFAULT_VOCAB } from "./vocab";

const person = (id: string, role: string, isPrimary: boolean, phone: string | null) => ({ key: id + role, role, name: id, personId: id, isPrimary, open: false, phone });
const app = (over: object) => ({ description: "Bills people", stack: [{ status: "current" }], people: [person("dana", "support", true, "1"), person("luis", "support", false, "2")], ...over }) as unknown as AppSummary;
const keys = (apps: AppSummary[], days = 1) => gaps(apps, days, DEFAULT_VOCAB).map((g) => g.key);

it("lists only what keeps a question from being answered, the call list first", () => {
  expect(keys([app({})])).toEqual([]);
  expect(keys([])).toEqual([]);
  expect(keys([app({})], 0)).toEqual(["cover"]);
  expect(keys([app({ people: [] }), app({ people: [person("dana", "support", true, null)], description: " ", stack: [] })], 0)).toEqual(["nobody", "phones", "cover", "purpose", "backup", "stack"]);
});
it("counts a person once, however many applications they look after", () => {
  const one = app({ people: [person("dana", "support", true, null)] });
  expect(gaps([one, one], 1, DEFAULT_VOCAB)[0]!.missing).toBe("1 person you would call has no number");
});
