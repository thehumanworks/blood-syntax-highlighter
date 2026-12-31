import eslint from "@eslint/js"
import ts from "typescript-eslint"
import globals from "globals"

export default [
  { ignores: ["dist/", "artifacts/", "lib/generated.ts", "grammar.js"] },
  eslint.configs.recommended,
  ...ts.configs.recommended,
  {
    files: ["**/*.mjs", "**/*.js", "**/*.ts"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      "no-control-regex": "off",
      "no-empty": ["error", { allowEmptyCatch: true }],
    },
  },
]
