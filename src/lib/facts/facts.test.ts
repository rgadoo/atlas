import { describe as suite, expect, it } from "vitest";
import { ask, choices, DEFAULT_COLUMNS, describe, EMPTY, fromQuery, matches, toCsv, toQuery, type FactField, type FactRow, type Question } from "./query";
import { guessType, makeKey, NOT_APPLICABLE, parseValue } from "./values";
import { replaceValue } from "@/lib/forms/facts";
import { docTitle, linkedDocument, matchDocument } from "@/lib/documents";
import { factFields, STARTERS } from "./fields";
import { DEFAULT_VOCAB } from "@/lib/vocab";

const fields: FactField[] = [
  ...DEFAULT_COLUMNS.map((key) => ({ key, label: key, group: "Basics", kind: "text" as const })),
  { key: "tech", label: "Technology", group: "T", kind: "text" },
  { key: "devs", label: "Developers", group: "P", kind: "number" },
  { key: "x.mfa", label: "Users use MFA", group: "S", kind: "text", order: ["Yes", "No"] },
  { key: "x.due", label: "Due", group: "S", kind: "date" },
];
const row = (code: string, values: Record<string, string[]>): FactRow => ({ id: code, code, name: `App ${code}`, values });
const rows = [
  row("A", { tier: ["1"], tech: [".NET 8", "Oracle"], devs: ["10"], "x.mfa": ["Yes"], "x.due": ["2027-01-15"] }),
  row("B", { tier: ["2"], tech: ["Oracle"], devs: ["9"], "x.mfa": ["No"] }),
  row("C", { tier: ["1"], devs: ["0"] }),
  row("D", { tier: ["3"], "x.mfa": [NOT_APPLICABLE], "x.due": ["2026-12-01"] }),
];
const q = (x: Partial<Question>): Question => ({ ...EMPTY, ...x });
const codes = (x: Partial<Question>) => ask(rows, fields, q(x)).rows.map((r) => r.code).join("");

suite("questions", () => {
  it("never treats not knowing as an answer", () => {
    expect(codes({ filters: [{ field: "x.mfa", op: "is", values: ["No"] }] })).toBe("B");
    expect(codes({ filters: [{ field: "x.mfa", op: "not", values: ["Yes"] }] })).toBe("BCD"); // C isn't known, so it stays in
    expect(codes({ filters: [{ field: "x.mfa", op: "not", values: ["Yes", ""] }] })).toBe("BD");
    expect(codes({ filters: [{ field: "x.mfa", op: "is", values: ["No", ""] }] })).toBe("BC");
    expect(codes({ filters: [{ field: "x.mfa", op: "empty", values: [] }] })).toBe("C");
    expect(codes({ filters: [{ field: "x.mfa", op: "filled", values: [] }] })).toBe("ABD");
  });
  it("combines filters, and compares numbers and dates properly", () => {
    expect(codes({ filters: [{ field: "tier", op: "is", values: ["1", "2"] }, { field: "tech", op: "has", values: ["oracle"] }] })).toBe("AB");
    expect(codes({ filters: [{ field: "devs", op: "min", values: ["9"] }] })).toBe("AB");
    expect(codes({ filters: [{ field: "devs", op: "max", values: ["9"] }] })).toBe("BC");
    expect(codes({ filters: [{ field: "x.due", op: "max", values: ["2026-12-31"] }] })).toBe("D");
    expect(matches(rows[3]!, { field: "x.mfa", op: "min", values: ["1"] }, "number")).toBe(false);
  });
  it("finds every word, anywhere in an app's facts", () => {
    expect(codes({ q: "oracle app" })).toBe("AB");
    expect(codes({ q: "oracle .net" })).toBe("A");
    expect(codes({ q: "nothing" })).toBe("");
  });
  it("sorts numbers as numbers and keeps unknown last both ways", () => {
    expect(codes({ sort: "devs" })).toBe("CBAD");
    expect(codes({ sort: "devs", desc: true })).toBe("ABCD");
    expect(codes({ sort: "x.mfa" })).toBe("ABDC");
  });
  it("groups an app under each of its values, with unknown last", () => {
    const g = ask(rows, fields, q({ group: "tech" })).groups!;
    expect(g.map((x) => [x.value, x.rows.map((r) => r.code).join("")])).toEqual([[".NET 8", "A"], ["Oracle", "AB"], ["", "CD"]]);
  });
  it("counts what each choice would show given the other filters", () => {
    const c = choices(rows, fields, q({ filters: [{ field: "tier", op: "is", values: ["1"] }] }));
    expect(c["x.mfa"]).toEqual([{ value: "Yes", count: 1 }, { value: "No", count: 0 }, { value: NOT_APPLICABLE, count: 0 }, { value: "", count: 1 }]);
    expect(c.tier!.map((x) => x.count)).toEqual([2, 1, 1]);
  });
});

suite("addresses", () => {
  it("survive a round trip with awkward characters", () => {
    const x = q({ q: "a & b", filters: [{ field: "x.mfa", op: "is", values: ["50% | ~yes~", "", "é&=+#"] }, { field: "tech", op: "empty", values: [] }], columns: ["tech", "tier"], group: "tier", sort: "devs", desc: true });
    expect(fromQuery(new URLSearchParams(toQuery(x)), fields)).toEqual({ question: x, dropped: [] });
    expect(toQuery(EMPTY)).toBe("");
    const single = q({ filters: [{ field: "x.mfa", op: "is", values: [""] }] });
    expect(fromQuery(new URLSearchParams(toQuery(single)), fields).question).toEqual(single);
    const none = q({ columns: [] });
    expect(fromQuery(new URLSearchParams(toQuery(none)), fields).question).toEqual(none);
  });
  it("say which parts they had to leave out", () => {
    const { question, dropped } = fromQuery({ f: ["gone~is~1", "tier~is", "tier~bogus~1", "tier~is~2"], cols: "tier,old", group: "lost", sort: "-tier" }, fields);
    expect(question.filters).toEqual([{ field: "tier", op: "is", values: ["2"] }]);
    expect([question.columns, question.group, question.sort, question.desc]).toEqual([["tier"], null, "tier", true]);
    expect(dropped).toEqual(["gone", "tier", "old", "lost"]);
  });
  it("ready-made questions only use facts that exist", () => {
    const all = factFields(DEFAULT_VOCAB, []);
    for (const s of STARTERS) expect([s.name, fromQuery(new URLSearchParams(s.query), all).dropped]).toEqual([s.name, []]);
  });
  it("follow a renamed answer, leaving the rest alone", () => {
    const before = toQuery(q({ filters: [{ field: "x.a", op: "is", values: ["VPN w MFA", "SSO"] }, { field: "x.b", op: "is", values: ["VPN w MFA"] }], columns: ["x.a"], sort: "x.a" }));
    const after = replaceValue(before, "x.a", "VPN w MFA", "SSO");
    expect(new URLSearchParams(after).getAll("f")).toEqual(["x.a~is~SSO", "x.b~is~VPN%20w%20MFA"]);
    expect(new URLSearchParams(after).get("sort")).toBe("x.a");
    expect(replaceValue("f=x.a~is~Old", "x.a", "Old", "New")).toBe(new URLSearchParams({ f: "x.a~is~New" }).toString());
  });
  it("read as plain words", () => {
    expect(describe({ field: "x.due", op: "max", values: ["2026-12-31"] }, fields.at(-1)!)).toBe("Due up to Dec 31, 2026");
    expect(describe({ field: "tier", op: "is", values: ["1", ""] }, { ...fields[1]!, label: "Tier" })).toBe("Tier is 1 or not known");
  });
});

suite("download", () => {
  it("can't smuggle a formula into Excel, and keeps quotes and lines inside their cell", () => {
    const csv = toCsv([row("Z", { tech: ['=HYPERLINK("http://x")'], tier: ["-5"], "x.mfa": ["a\nb"], support: ["＝1+1"] })], fields, q({ columns: ["tech", "tier", "x.mfa", "support", "devs"] }));
    expect(csv).toBe('\uFEFF"Code","Application","Technology","tier","Users use MFA","support","Developers"\r\n"Z","App Z","\'=HYPERLINK(""http://x"")","-5","a\nb","\'＝1+1","Not known"\r\n');
  });
});

suite("answers", () => {
  it("are read into one form per type", () => {
    expect(parseValue("yes_no", [], " y ")).toEqual({ value: "Yes" });
    expect(parseValue("yes_no", [], "SaaS")).toHaveProperty("error");
    expect(parseValue("choice", ["VPN with MFA"], "vpn  with mfa")).toEqual({ value: "VPN with MFA" });
    expect(parseValue("choice", [], "New one")).toEqual({ value: "New one", newOption: "New one" });
    expect(parseValue("text", [], "N/A")).toEqual({ value: NOT_APPLICABLE });
    expect(parseValue("date", [], NOT_APPLICABLE)).toEqual({ value: NOT_APPLICABLE });
    expect(parseValue("number", [], "1,250")).toEqual({ value: "1250" });
    expect(parseValue("date", [], "12/31/2026")).toEqual({ value: "2026-12-31" });
    expect(parseValue("date", [], "2026-02-30")).toHaveProperty("error");
    expect(parseValue("link", [], "javascript:alert(1)")).toHaveProperty("error");
    expect(parseValue("text", [], "  ")).toEqual({ value: null });
  });
  it("give a column its type", () => {
    expect(guessType(["Yes", "no", "NA", ""])).toEqual({ type: "yes_no", options: [] });
    expect(guessType(["No", "Yes", "SaaS", "no", "Yes", "No"])).toEqual({ type: "choice", options: ["No", "SaaS", "Yes"] });
    expect(guessType(["Follow up on the data clean-up plan", "Follow up on the data clean-up plan"]).type).toBe("text");
    expect(guessType(["one thing", "another", "a third"]).type).toBe("text");
    expect(guessType(["first line\nsecond"]).type).toBe("long_text");
    expect(guessType(["2026-01-02"]).type).toBe("date");
    expect(guessType(["", "NA"]).type).toBe("text");
  });
  it("make keys that don't clash", () => {
    expect(makeKey("MFA (regular user login)?", new Set())).toBe("mfa_regular_user_login");
    expect(makeKey("Notes", new Set(["notes", "notes_2"]))).toBe("notes_3");
    expect(makeKey("???", new Set())).toBe("field");
  });
});

suite("uploaded documents", () => {
  const apps = [{ code: "BHB", name: "Billing Hub" }, { code: "BHR", name: "Billing Hub Reports" }, { code: "ORC", name: "Order Center" }];
  const about = (path: string, body = "") => matchDocument(path, body, apps)?.app.code ?? null;
  it("find their app by file name, title, then folder", () => {
    expect(about("out/orc.md")).toBe("ORC");
    expect(about("order-center.md")).toBe("ORC");
    expect(about("x.md", "# Billing Hub Reports overview")).toBe("BHR");
    expect(about("x.md", "# Billing Hub overview")).toBe("BHB");
    expect(about("x.md", "# Orders (ORC)")).toBe("ORC");
    expect(about("Order Center/api.md", "# API")).toBe("ORC");
    expect(about("risk-register.md", "# Risk register\nBilling Hub is mentioned below")).toBeNull();
  });
  it("link to each other by path, or by a name only one of them has", () => {
    const files = { "k/a/README.md": "1", "k/b/README.md": "2", "k/risks.md": "3" };
    expect(linkedDocument("k/a/x.md", "README.md", files)).toBe("1");
    expect(linkedDocument("k/a/x.md", "../b/README.md#top", files)).toBe("2");
    expect(linkedDocument("k/x.md", "README.md", files)).toBeUndefined();
    expect(linkedDocument("x.md", "docs/Risks.md", files)).toBe("3");
    expect(linkedDocument("x.md", "javascript:alert(1)", files)).toBeUndefined();
    expect(linkedDocument("x.md", "%E0%A4%A", files)).toBeUndefined();
  });
  it("take their title from the first heading, or the file name", () => {
    expect(docTitle("a/key-takeaways.md", "text")).toBe("Key takeaways");
    expect(docTitle("a.md", "\n# The **big** one #\n")).toBe("The big one");
  });
});

suite("values that must not change on the way in", () => {
  it("keeps codes with leading zeros and long ids as text", () => {
    expect(guessType(["00451", "00452", "1200"]).type).toBe("text");
    expect(guessType(["12345678901234567890", "98765432109876543210"]).type).toBe("text");
    expect(guessType(["0.5", "12", "0"]).type).toBe("number");
    expect(parseValue("number", [], "12345678901234567890").error).toContain("15 digits");
  });
  it("drops codes no screen shows, and names no field after a JavaScript word", () => {
    expect(parseValue("text", [], "a\u0000b")).toEqual({ value: "ab" });
    expect(makeKey("Constructor", new Set())).toBe("constructor_2");
  });
});
