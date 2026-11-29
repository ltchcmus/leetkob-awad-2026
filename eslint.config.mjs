import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "node_modules/**",
      "data/**",
      "tmp/**",
      "output/**",
      "frontend/**",
    ],
  },
  js.configs.recommended,
  {
    files: ["datasets/official-dev/eval.mjs"],
    languageOptions: { globals: { console: "readonly", process: "readonly" } },
  },
  ...tseslint.configs.recommended,
  { files: ["**/*.ts"], rules: { "no-undef": "off" } },
);
