import { describe, expect, it } from "vitest";
import { alikeFinder, familyAndVersion, guessCategory, isNone, looksAlike, makeCode, nameKey, parseAppName, parseLifecycle, parseTier, splitPeople, splitStack, techKey, appsAlike } from "./cells";
import { guessColumns, guessField, isField } from "./fields";

describe("column headers", () => {
  it("recognises the usual inventory headers", () => {
    const headers = ["Business Unit", "Application Name", "IT Owner/Manager", "Product Owner", "Database", "Tech stack and hosting notes", "Lead/Architect", "Application Tier", "Dev Team - Headcount"];
    expect(headers.map(guessField)).toEqual(["area", "name", "managers", "owners", "database", "stack", "architects", "tier", "developers"]);
  });

  it("prefers the longest phrase and leaves unknown headers alone", () => {
    expect(guessField("Database Server")).toBe("database");
    expect(guessField("GitHub Repo URL")).toBe("repository");
    expect(guessField("Last reviewed")).toBeNull();
  });

  it("reads a column naming the stack with hosting or the database as the stack", () => {
    expect(guessField("Tech stack, hosting (on-prem/cloud)")).toBe("stack");
    expect(guessField("Technology stack / database")).toBe("stack");
    expect(guessField("Database platform version")).toBe("database");
    expect(guessField("On-prem/cloud")).toBe("hosting");
  });

  it("gives a single-column field to the first column only, and uses remembered choices", () => {
    expect(guessColumns(["App Name", "Name", "Database", "DB"])).toEqual(["name", null, "database", "database"]);
    expect(guessColumns(["App Name", "Notes"], { notes: null, "app name": "name" })).toEqual(["name", null]);
  });
});

describe("app names", () => {
  it("splits a code out of the name", () => {
    expect(parseAppName("Billing Hub (BHB)")).toEqual({ name: "Billing Hub", code: "BHB" });
    expect(parseAppName(" Billing  Hub [bhb] ")).toEqual({ name: "Billing Hub", code: "bhb" });
    expect(parseAppName("BHB - Billing Hub")).toEqual({ name: "Billing Hub", code: "BHB" });
    expect(parseAppName("Billing Hub")).toEqual({ name: "Billing Hub", code: null });
    expect(parseAppName("Reports (legacy version 2)")).toEqual({ name: "Reports (legacy version 2)", code: null });
    expect(parseAppName("Customer Portal (Legacy)")).toEqual({ name: "Customer Portal (Legacy)", code: null });
    expect(parseAppName("Claims Viewer (v2)")).toEqual({ name: "Claims Viewer (v2)", code: null });
  });

  it("makes a unique code from initials", () => {
    const taken = new Set(["BHB"]);
    expect(makeCode("Billing Hub", (c) => taken.has(c))).toBe("BHU");
    expect(makeCode("Portal of the Billing Hub", (c) => taken.has(c))).toBe("PBH");
    expect(makeCode("Billing Hub Batch", (c) => taken.has(c))).toBe("BHB2");
  });
});

describe("small fields", () => {
  it("reads tiers", () => {
    expect(["1", "Tier 2", "T3", "4.0", "1 - Critical", "", "NA", "7", "high", "Tier-1", "T-2", "Tier II", "tier iv", "10", "Tier 9"].map(parseTier)).toEqual([1, 2, 3, 4, 1, null, null, "invalid", 2, 1, 2, 2, 4, "invalid", "invalid"]);
  });

  it("reads lifecycles", () => {
    expect(["Production", "KTLO", "Sunset", "Decommissioned", "", "weird"].map(parseLifecycle)).toEqual(["active", "maintenance", "retiring", "retired", null, "invalid"]);
  });

  it("knows the ways of saying nobody", () => {
    expect(["NA", "n/a", "N / A", "None", "-", "—"].every(isNone)).toBe(true);
    expect(isNone("Nadia")).toBe(false);
  });
});

describe("people cells", () => {
  it("splits names and marks the primary one", () => {
    expect(splitPeople("Sam Ortiz*; Riya Kapoor, Jordan Lee")).toEqual([
      { kind: "person", name: "Sam Ortiz", primary: true },
      { kind: "person", name: "Riya Kapoor", primary: false },
      { kind: "person", name: "Jordan Lee", primary: false },
    ]);
    expect(splitPeople("Alex Chen and Morgan Hale\nPat Quinn")).toHaveLength(3);
  });

  it("turns TBD and '(Open)' into open positions", () => {
    expect(splitPeople("Sam Ortiz, TBD, Senior Developer (Open), Developer - Vacant")).toEqual([
      { kind: "person", name: "Sam Ortiz", primary: false },
      { kind: "open", title: null, primary: false },
      { kind: "open", title: "Senior Developer", primary: false },
      { kind: "open", title: "Developer", primary: false },
    ]);
  });

  it("reads NA as nobody and drops notes and FTE figures", () => {
    expect(splitPeople("N/A")).toBe("none");
    expect(splitPeople("")).toEqual([]);
    expect(splitPeople("Sam Ortiz (contractor) 0.5, Riya Kapoor 50%, 1.0")).toEqual([
      { kind: "person", name: "Sam Ortiz", primary: false },
      { kind: "person", name: "Riya Kapoor", primary: false },
    ]);
  });

  it("compares names loosely and spots lookalikes", () => {
    expect(nameKey("  José  O'Neil-Smith. ")).toBe("jose o'neil-smith");
    expect(looksAlike(nameKey("Sam Ortis"), nameKey("Sam Ortiz"))).toBe(true);
    expect(looksAlike(nameKey("Sam Ortiz"), nameKey("Samuel Ortiz"))).toBe(true);
    expect(looksAlike(nameKey("S. Ortiz"), nameKey("Sam Ortiz"))).toBe(true);
    expect(looksAlike(nameKey("Sam"), nameKey("Sam Ortiz"))).toBe(true);
    expect(looksAlike(nameKey("Sam Ortiz"), nameKey("Ortiz"))).toBe(true);
    expect(looksAlike(nameKey("Sam"), nameKey("Samir Khan"))).toBe(false);
    expect(looksAlike(nameKey("Sam Ortiz"), nameKey("Dan Ortiz"))).toBe(false);
    expect(looksAlike(nameKey("Ana Lee"), nameKey("Ian Lee"))).toBe(false);
    expect(looksAlike(nameKey("Toby Wren"), nameKey("Tobias Wren"))).toBe(true);
    expect(looksAlike(nameKey("Bob Wren"), nameKey("Robert Wren"))).toBe(true);
  });
});

describe("stack cells", () => {
  it("splits on the usual separators and keeps bracketed text as its own part", () => {
    expect(splitStack(".NET 8, SQL Server 2019 (AWS); Windows Server 2019 and IIS")).toEqual([".NET 8", "SQL Server 2019", "AWS", "Windows Server 2019", "IIS"]);
    expect(splitStack("PL/SQL / Oracle 19c")).toEqual(["PL/SQL", "Oracle 19c"]);
    expect(splitStack(".NET 8, .net 8, NA")).toEqual([".NET 8"]);
  });

  it("compares technology names on letters and digits only", () => {
    expect(techKey(".NET 8")).toBe(techKey("NET8"));
    expect(techKey("MS SQL 2019")).toBe(techKey("SQL 2019"));
    expect(techKey("Microsoft Access 2016")).toBe(techKey("Access 2016"));
  });

  it("guesses a category and version for new technologies", () => {
    expect(["MySQL 8", "Cloud-X Hosting", "Ubuntu 22.04", "Python 3.12", "ASP.NET Web API", "Tomcat 9", "Something"].map(guessCategory)).toEqual(["database", "hosting", "os", "runtime", "framework", "tool", "framework"]);
    expect(familyAndVersion("Windows Server 2012 R2")).toEqual({ family: "Windows Server", version: "2012 R2" });
    expect(familyAndVersion("Oracle 19c")).toEqual({ family: "Oracle", version: "19c" });
    expect(familyAndVersion("Crystal Reports")).toEqual({ family: "Crystal Reports", version: null });
  });
});

describe("cells that used to be read wrongly", () => {
  const names = (c: string) => (splitPeople(c) as { name?: string }[]).map((p) => p.name);
  it("turns family-name-first lists around, and leaves other lists alone", () => {
    expect(names("Ortiz, Sam; Patel, Uma")).toEqual(["Sam Ortiz", "Uma Patel"]);
    expect(splitPeople("Ortiz, Sam*\nPatel, Uma (contractor)")).toEqual([{ kind: "person", name: "Sam Ortiz", primary: true }, { kind: "person", name: "Uma Patel", primary: false }]);
    expect(names("Sam Ortiz, Uma Patel; Dana Lee, Ian Fox")).toEqual(["Sam Ortiz", "Uma Patel", "Dana Lee", "Ian Fox"]);
    expect(names("Sam, Riya; Uma")).toEqual(["Sam", "Riya", "Uma"]);
  });
  it("keeps names in any alphabet", () => {
    expect(names("Анна Иванова, 山田太郎")).toEqual(["Анна Иванова", "山田太郎"]);
    expect(nameKey("Анна Иванова")).not.toBe("");
  });
  it("tells C# from C++ and Java 18 from Java 1.8", () => {
    expect(splitStack("C#, C++, C")).toEqual(["C#", "C++", "C"]);
    expect(techKey("Java 1.8")).not.toBe(techKey("Java 18"));
    expect(techKey("Microsoft .NET 4.8.")).toBe(techKey("NET 4.8"));
    expect(techKey("ASP.NET")).toBe(techKey("asp net"));
  });
  it("isn't slowed down by a hostile cell or a long list of names", () => {
    const start = performance.now();
    splitPeople(`a${" ".repeat(9_000)}b`);
    splitStack(`a${" ".repeat(9_000)}b${"(".repeat(900)}`);
    const letters = "abcdefghijklmnopqrstuvwxyz";
    const keys = Array.from({ length: 2000 }, (_, i) => `${letters[i % 26]}${letters[(i * 7) % 26]}${letters[(i * 3) % 23]}ora ${letters[(i * 5) % 26]}${letters[(i * 11) % 25]}${letters[i % 19]}son`);
    const find = alikeFinder(keys.map((key) => ({ key, item: key })));
    for (const k of keys) find(k);
    expect(performance.now() - start).toBeLessThan(3000);
  });
  it("finds the same lookalikes as comparing every pair", () => {
    const keys = ["sam ortiz", "samuel ortiz", "s ortiz", "sam", "sam ortis", "uma patel", "uma pattel", "riya kapoor", "r kapoor", "dana nguyen", "sma ortiz"];
    const find = alikeFinder(keys.map((key) => ({ key, item: key })));
    for (const k of keys) expect(find(k), k).toEqual(keys.filter((o) => looksAlike(k, o)));
  });
  it("isn't fooled by the word constructor", () => {
    expect(guessColumns(["constructor", "Name"])).toEqual([null, "name"]);
    expect(isField("constructor")).toBe(false);
  });
});

describe("names of apps that are probably the same", () => {
  it.each([["Payrol Bridge", "Payroll Bridge"], ["Travel Claims System", "Travel Claims"], ["Order Centre", "Order Center"], ["Order On-line", "Order Online"], ["Record Search", "Records Search"], ["Warehouse Mgr", "Warehouse Manager"], ["Complaint Tracking", "Complaint Tracker"], ["Site Safety", "Site Safety Log"], ["Identity Dir", "Identity Directory"]])("%s / %s", (a, b) => {
    expect(appsAlike(a, b)).toBe(true);
    expect(appsAlike(b, a)).toBe(true);
  });
  it.each([["Billing Hub", "Order Hub"], ["Billing", "Billing Hub"], ["Order Center", "Order History"], ["Portal 1", "Portal 2"], ["Case Tracker 2019", "Case Tracker 2020"]])("%s and %s differ", (a, b) => expect(appsAlike(a, b)).toBe(false));
});
