import { defineConfig } from "vitest/config";

// Engine tests are pure TypeScript, so no React or Tailwind plugins are needed here.
export default defineConfig({ test: { environment: "node", include: ["src/**/*.test.ts"] } });
