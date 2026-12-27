import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = defineConfig([
  ...nextVitals,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "**/.next/**",
    "**/dist/**",
    "mobile/src/**", // Residui locali gitignored del precedente client.
    "mobile/build/**",
    "mobile/.dart_tool/**",
    "mobile/android/**/build/**",
    "desktop/main.js",
    "desktop/preload.js",
    "desktop/server/**/*.js",
    "desktop/server-dist/**",
  ]),
]);

export default eslintConfig;
