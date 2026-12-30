import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["src/**/*.test.ts"],
    // The *.db.test.ts files share one scratch database, so files run one at a time.
    fileParallelism: false,
    coverage: {
      provider: "v8",
      // The rules and everything that saves or guards data. Pages are checked by using them, not here.
      include: ["src/lib/**/*.ts", "src/proxy.ts", "src/app/**/actions.ts", "src/app/**/route.ts"],
      exclude: ["src/lib/db.ts", "**/*.test.ts"],
      reporter: ["text"],
      // Below this the checks fail. Only with a scratch database: without one the save tests are skipped.
      thresholds: process.env.EDGE_DATABASE_URL ? { lines: 88, functions: 85, statements: 85, branches: 75 } : undefined,
    },
  },
});
