import path from "node:path";
import { defineConfig } from "vitest/config";

const here = (...parts: string[]) => path.join(import.meta.dirname, ...parts);

export default defineConfig({
  resolve: {
    alias: [
      { find: /^resources\//, replacement: `${here("openfront/resources")}/` },
      {
        find: /^@openfront\/zbin$/,
        replacement: here("openfront/packages/zbin/src/index.ts"),
      },
      {
        find: /^@openfront\/([^/]+)\//,
        replacement: `${here("openfront/packages")}/$1/src/`,
      },
      { find: /^zod$/, replacement: here("node_modules/zod") },
    ],
  },
  test: {
    include: ["tests/**/*.test.ts"],
    // Newer versions of Node have a localStorage that hides the one of jsdom.
    execArgv: ["--no-experimental-webstorage"],
  },
});
