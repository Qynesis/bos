import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@next/next/no-img-element": "off",
    },
  },
  // Module boundary: UI and routes must not reach into another module's service internals via deep relative paths.
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: ["../../modules/*/*", "../../../modules/*/*"], message: "Import modules via @/modules/<name>/..." }] },
      ],
    },
  },
  globalIgnores([".next/**", ".next-e2e/**", ".playwright-mcp/**", "out/**", "build/**", "next-env.d.ts", "src/generated/**", "playwright-report/**", "test-results/**", "public/pdf.worker.min.mjs"]),
]);
