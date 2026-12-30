import { afterEach, beforeEach, expect, it, vi } from "vitest";

const order: string[] = [];
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ connection: async () => void order.push("wait for a visit") }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));

import { isAdmin } from "./admin";

beforeEach(() => {
  order.length = 0;
  vi.stubEnv("ATLAS_ADMIN_KEY", "a-key-for-tests");
  vi.spyOn(Date, "now").mockImplementation(() => (order.push("read the clock"), 0));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// The other way round, Next.js logs "encountered the unstable value Date.now() while prerendering" on every page that asks.
it("waits for a real visit before it reads the clock", async () => {
  expect(await isAdmin()).toBe(false);
  expect(order[0]).toBe("wait for a visit");
  expect(order).toContain("read the clock");
});
