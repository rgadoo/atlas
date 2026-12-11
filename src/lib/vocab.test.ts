import { describe, expect, it } from "vitest";
import { count, DEFAULT_VOCAB, lower, readVocab, roleLabel, vocabToStore } from "./vocab";

describe("readVocab", () => {
  it("uses the defaults when nothing is stored", () => {
    expect(readVocab(undefined)).toEqual(DEFAULT_VOCAB);
    expect(readVocab("junk")).toEqual(DEFAULT_VOCAB);
    expect(readVocab([])).toEqual(DEFAULT_VOCAB);
  });

  it("puts stored words over the defaults and ignores anything unusable", () => {
    const v = readVocab({ businessArea: "  Program   area ", siteName: "", applications: "x".repeat(41), people: 7, unknown: "Hi", tagline: "<b>bold</b>" });
    expect(v.businessArea).toBe("Program area");
    expect(v.siteName).toBe("Atlas");
    expect(v.applications).toBe("Applications");
    expect(v.people).toBe("People");
    expect(v.tagline).toBe("App portfolio");
    expect(v).not.toHaveProperty("unknown");
  });
});

describe("vocabToStore", () => {
  it("keeps only words that differ from the defaults; blank means default", () => {
    expect(vocabToStore({ businessArea: "Program area", applications: "Applications", people: "  ", siteName: undefined })).toEqual({ value: { businessArea: "Program area" } });
  });

  it("refuses words that would break the layout", () => {
    expect(vocabToStore({ tagline: "x".repeat(41) })).toEqual({ error: "“Tagline” can be at most 40 characters, without < or >." });
    expect(vocabToStore({ tagline: "<script>" })).toHaveProperty("error");
  });
});

describe("words in sentences", () => {
  it("lowercases ordinary words but keeps acronyms", () => {
    expect(lower("Business areas")).toBe("business areas");
    expect(lower("IT Systems")).toBe("IT systems");
    expect(lower("DBA")).toBe("DBA");
  });

  it("counts in the site's words", () => {
    expect(count(1, "Program area", "Program areas")).toBe("1 program area");
    expect(count(6, "Program area", "Program areas")).toBe("6 program areas");
  });

  it("names roles from the vocabulary", () => {
    const v = readVocab({ "role.business_owner": "Program owner" });
    expect(roleLabel(v, "business_owner")).toBe("Program owner");
    expect(roleLabel(v, "developer")).toBe("Developer");
  });
});
