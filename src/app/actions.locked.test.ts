/**
 * Nothing may be written while editing is off. This opens every "use server" file by itself, so an action
 * added later is checked too, and calls each action the way a crafted request would, without a valid cookie.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ cookie: undefined as string | undefined, touched: [] as string[] }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (jar.cookie === undefined ? undefined : { value: jar.cookie }), set: () => jar.touched.push("cookie set"), delete: () => {} }),
  headers: async () => new Headers(),
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));
vi.mock("@/lib/db", () => ({
  prisma: new Proxy({}, {
    get(_, name) {
      jar.touched.push(`prisma.${String(name)}`);
      throw new Error("the database was used");
    },
  }),
}));
vi.mock("@/lib/data", () => ({ getFacts: async () => ({ fields: [], rows: [] }) }));

const files = import.meta.glob<Record<string, unknown>>("./**/actions.ts");
/** The only two that must work while editing is off: turning it on, and off. */
const OPEN = ["./admin/actions.ts unlock", "./admin/actions.ts lock"];

const form = () => {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ id: "00000000-0000-4000-8000-000000000000", appId: "00000000-0000-4000-8000-000000000000", name: "X", status: "linked", archive: "yes" })) fd.set(k, v);
  return fd;
};

describe("saving while editing is off", () => {
  beforeEach(() => {
    vi.stubEnv("ATLAS_ADMIN_KEY", "a-test-key");
    jar.cookie = undefined;
    jar.touched = [];
  });

  it("finds the action files", () => expect(Object.keys(files).length).toBeGreaterThanOrEqual(14));

  for (const [path, load] of Object.entries(files)) {
    it(`${path} refuses every action and never reaches the database`, async () => {
      const actions = Object.entries(await load()).filter((e): e is [string, (...a: unknown[]) => Promise<unknown>] => typeof e[1] === "function" && !OPEN.includes(`${path} ${e[0]}`));
      for (const cookie of [undefined, "", "9999999999999.forged", `${Date.now() + 1000}.${"A".repeat(43)}`]) {
        jar.cookie = cookie;
        for (const [name, action] of actions) {
          // Actions tied to a form take (state, formData); the others take the form alone.
          const args = action.length >= 2 ? [{ error: null, saved: false, n: 0 }, form()] : [form()];
          const result = await action(...args).catch((e: Error) => e.message);
          const refused = typeof result === "string" ? result.startsWith("redirect /admin?next=") : /turned off/.test(String((result as { error?: string })?.error));
          expect(refused, `${name} answered ${JSON.stringify(result)}`).toBe(true);
        }
      }
      expect(jar.touched).toEqual([]);
    });
  }

  it("turning editing on needs the right key, and sends nobody to another site", async () => {
    const { unlock } = (await files["./admin/actions.ts"]!()) as { unlock: (s: unknown, fd: FormData) => Promise<{ error: string }> };
    const fd = new FormData();
    fd.set("key", "wrong");
    fd.set("next", "//evil.example");
    expect((await unlock({ error: null }, fd)).error).toMatch(/doesn't match/);
    expect(jar.touched).toEqual([]);
    fd.set("key", "a-test-key");
    await expect(unlock({ error: null }, fd)).rejects.toThrow("redirect /admin");
    expect(jar.touched).toEqual(["cookie set"]);
  });

  it("pauses after ten wrong keys, even for the right one", async () => {
    const { unlock } = (await files["./admin/actions.ts"]!()) as { unlock: (s: unknown, fd: FormData) => Promise<{ error: string }> };
    const fd = new FormData();
    fd.set("key", "wrong");
    for (let i = 0; i < 10; i++) await unlock({ error: null }, fd);
    fd.set("key", "a-test-key");
    expect((await unlock({ error: null }, fd)).error).toMatch(/Too many wrong keys/);
  });

  it("stays off without a key set", async () => {
    vi.stubEnv("ATLAS_ADMIN_KEY", "");
    const { unlock } = (await files["./admin/actions.ts"]!()) as { unlock: (s: unknown, fd: FormData) => Promise<{ error: string }> };
    const fd = new FormData();
    fd.set("key", "");
    expect((await unlock({ error: null }, fd)).error).toMatch(/no key/);
  });
});
