import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["dist/**", "public/**"] },
  js.configs.recommended,
  {
    files: ["src/**/*.{js,jsx}"],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
  {
    files: ["*.config.js", "src/**/*.test.js"],
    languageOptions: { globals: globals.node },
  },
];
