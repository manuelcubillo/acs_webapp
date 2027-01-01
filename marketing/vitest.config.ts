import path from "node:path";
import { defineConfig } from "vitest/config";

/** Unit tests only: nothing here needs a network, a browser or a database. */
export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
