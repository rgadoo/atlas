import { describe, expect, it } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { assertUnmoved, attempt, day, dayValue, FormError, tags, text, ticked, uuid } from "./common";

describe("reading form boxes", () => {
  it("trims text and checks length, emptiness and odd characters", () => {
    expect(text({ a: "  Hi " }, "a", "Name")).toBe("Hi");
    expect(text({}, "a", "Name")).toBe("");
    expect(() => text({ a: " " }, "a", "Name", { required: true })).toThrow("Name can't be empty.");
    expect(() => text({ a: "x".repeat(5) }, "a", "Name", { max: 4 })).toThrow("too long");
    expect(() => text({ a: "a\nb" }, "a", "Name")).toThrow("can't be saved");
    expect(text({ a: "a\nb" }, "a", "Note", { multiline: true })).toBe("a\nb");
  });

  it("splits tags, dropping blanks and repeats in any case", () => {
    expect(tags({ t: "PII, pii , Financial,," }, "t", "Data")).toEqual(["PII", "Financial"]);
  });

  it("reads dates as calendar days and refuses impossible ones", () => {
    expect(day({ d: "2026-03-01" }, "d", "Date")?.toISOString()).toBe("2026-03-01T00:00:00.000Z");
    expect(day({ d: "" }, "d", "Date")).toBeNull();
    expect(() => day({ d: "2026-02-30" }, "d", "Date")).toThrow("isn't a real date");
    expect(() => day({ d: "2026-13-01" }, "d", "Date")).toThrow("isn't a real date");
    expect(() => day({ d: "2026-00-15" }, "d", "Date")).toThrow("isn't a real date");
    expect(() => day({ d: "03/01/2026" }, "d", "Date")).toThrow("isn't a real date");
    expect(dayValue(new Date(Date.UTC(2026, 2, 1)))).toBe("2026-03-01");
  });

  it("reads tick boxes and ids", () => {
    expect([ticked({ x: "on" }, "x"), ticked({}, "x"), ticked({ x: "false" }, "x")]).toEqual([true, false, false]);
    expect(uuid("3F2504E0-4F89-11D3-9A0C-0305E82C3301")).toBe("3f2504e0-4f89-11d3-9a0c-0305e82c3301");
    expect(uuid("new")).toBeNull();
  });

  it("turns a FormError into a message and lets other errors through", async () => {
    expect(await attempt(async () => { throw new FormError("Nope."); })).toEqual({ error: "Nope." });
    await expect(attempt(async () => { throw new Error("boom"); })).rejects.toThrow("boom");
  });

  it("explains a save that met somebody else's, and refuses one made from an old page", async () => {
    const met = (code: string) => attempt(async () => { throw new Prisma.PrismaClientKnownRequestError("x", { code, clientVersion: "7" }); });
    expect((await met("P2025")).error).toContain("at the same moment");
    expect((await met("P2003")).error).toContain("at the same moment");
    expect((await met("P2028")).error).toContain("nothing was saved");
    await expect(met("P1001")).rejects.toThrow();
    expect(() => assertUnmoved("old", "new")).toThrow("Someone else changed this");
    expect(() => assertUnmoved(undefined, "new")).not.toThrow();
  });
});
