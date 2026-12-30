import { describe, expect, it } from "vitest";
import { backFrom, withNotice } from "./notice";

describe("going back after a save", () => {
  it("keeps the page's own address", () => {
    expect(withNotice("/find?tier=1&group=area#list", "added")).toBe("/find?tier=1&group=area&saved=added#list");
  });
  it("only ever goes to a page in Atlas", () => {
    const fd = (back: string) => {
      const f = new FormData();
      f.set("back", back);
      return f;
    };
    expect(backFrom(fd("/people?edit=1"), "/x")).toBe("/people?edit=1");
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "/.//evil.example", "/a/..//evil.example", ""]) expect(backFrom(fd(bad), "/x")).toBe("/x");
  });
});
