import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // The site is deployed on its own. Importing from the SaaS application
      // would couple both builds and could pull server code into this one.
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["../../../*", "**/../../src/*"],
              message: "marketing/ never imports from outside marketing/src. Use the @/ alias.",
            },
          ],
        },
      ],
    },
  },
  globalIgnores([".next/**", "next-env.d.ts"]),
]);
