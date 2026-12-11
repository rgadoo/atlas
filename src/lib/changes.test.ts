import { describe, expect, it } from "vitest";
import { diffFields, FIELD_LABEL, showValue, type AppFields } from "./changes";

const app = (over: Partial<AppFields> = {}): AppFields => ({
  code: "BHB",
  name: "Billing Hub",
  description: null,
  business_area: "Finance",
  tier: 1,
  lifecycle: "active",
  sourcing: "in_house",
  archived: false,
  stack: [".NET 8"],
  "role.developer": ["Sam Ortiz (primary)"],
  "link.repository": null,
  ...over,
});

describe("diffFields", () => {
  it("finds nothing when nothing changed", () => {
    expect(diffFields(new Map([["a", app()]]), new Map([["a", app()]]))).toEqual([]);
  });

  it("records each changed field with its old and new value", () => {
    const after = app({ tier: 2, stack: [".NET 10"], "link.repository": "acme/billing-hub" });
    expect(diffFields(new Map([["a", app()]]), new Map([["a", after]]))).toEqual([
      { applicationId: "a", field: "tier", oldValue: 1, newValue: 2 },
      { applicationId: "a", field: "stack", oldValue: [".NET 8"], newValue: [".NET 10"] },
      { applicationId: "a", field: "link.repository", oldValue: null, newValue: "acme/billing-hub" },
    ]);
  });

  it("records a new app's filled-in fields as set from empty, and skips the empty ones", () => {
    const changes = diffFields(new Map(), new Map([["a", app()]]));
    expect(changes.map((c) => c.field)).toEqual(["code", "name", "business_area", "tier", "lifecycle", "sourcing", "stack", "role.developer"]);
    expect(changes.every((c) => c.oldValue === null)).toBe(true);
  });

  it("records archiving, and clearing a field", () => {
    const changes = diffFields(new Map([["a", app()]]), new Map([["a", app({ archived: true, "role.developer": null })]]));
    expect(changes).toEqual([
      { applicationId: "a", field: "archived", oldValue: false, newValue: true },
      { applicationId: "a", field: "role.developer", oldValue: ["Sam Ortiz (primary)"], newValue: null },
    ]);
  });

  it("knows every field it can record", () => {
    for (const key of Object.keys(app())) expect(FIELD_LABEL[key]).toBeTruthy();
  });
});

describe("showValue", () => {
  it("reads like the rest of Atlas", () => {
    expect(showValue("tier", 1)).toBe("1");
    expect(showValue("stack", [".NET 8", "IIS"])).toBe(".NET 8, IIS");
    expect(showValue("lifecycle", "maintenance")).toBe("Maintenance");
    expect(showValue("sourcing", "in_house")).toBe("In-house");
    expect(showValue("archived", true)).toBe("Yes");
    expect(showValue("description", null)).toBeNull();
  });
});
