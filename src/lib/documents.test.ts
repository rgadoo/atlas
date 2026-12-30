import { describe, expect, it } from "vitest";
import { docTitle, linkedDocument, matchDocument } from "./documents";

const APPS = [{ code: "BHB", name: "Billing Hub" }, { code: "BHR", name: "Billing Hub Reports" }, { code: "EXD", name: "Expense Desk" }];
const match = (path: string, body = "") => {
  const m = matchDocument(path, body, APPS);
  return m && [m.app.code, m.how];
};

describe("which app a file is about", () => {
  it("goes by file name, then heading, then folder", () => {
    expect(match("notes/expense-desk.md")).toEqual(["EXD", "file name"]);
    expect(match("bhb.md")).toEqual(["BHB", "file name"]);
    expect(match("eval.md", "# Expense Desk: repository review")).toEqual(["EXD", "title"]);
    expect(match("eval.md", "# Review (exd)")).toEqual(["EXD", "title"]);
    expect(match("repos/EXD/readme.md", "# Read me")).toEqual(["EXD", "folder"]);
  });
  it("prefers the longer of two names that both fit, and never guesses", () => {
    expect(match("x.md", "# Billing Hub Reports")).toEqual(["BHR", "title"]);
    expect(match("x.md", "# Something else")).toBeNull();
    expect(matchDocument("same.md", "", [{ code: "A", name: "Same" }, { code: "B", name: "same" }])).toBeNull();
  });
});

describe("titles", () => {
  it("uses the first heading, or the file name", () => {
    expect(docTitle("a.md", "text\n\n## **Big** plan ##\n")).toBe("Big plan");
    expect(docTitle("folder/on-call_notes.md", "no heading")).toBe("On call notes");
    expect(docTitle("", "")).toBe("Untitled");
  });
});

describe("links between uploaded files", () => {
  const files = { "repo/a.md": "1", "repo/docs/b.md": "2", "other/c.md": "3" };
  it("follows relative paths and unique names", () => {
    expect(linkedDocument("repo/a.md", "docs/b.md#part", files)).toBe("2");
    expect(linkedDocument("repo/docs/b.md", "../a.md", files)).toBe("1");
    expect(linkedDocument("repo/a.md", "lost/C.md", files)).toBe("3");
  });
  it("leaves alone what it can't place", () => {
    for (const href of ["", "/a.md", "%E0%A4%A", "nope.md", "__proto__", "constructor"]) expect(linkedDocument("repo/a.md", href, files), href).toBeUndefined();
  });
});
