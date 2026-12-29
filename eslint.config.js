import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

export default [
  { ignores: ["dist/", "server/", "src-tauri/", "node_modules/", "e2e/.artifacts/"] },
  js.configs.recommended,
  {
    files: ["src/**/*.{js,jsx}"],
    ...reactHooks.configs.flat.recommended,
  },
  {
    languageOptions: { globals: globals.browser, parserOptions: { ecmaFeatures: { jsx: true } } },
    rules: {
      eqeqeq: ["error", "always", { null: "ignore" }],
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^React$" }],
    },
  },
  {
    files: ["*.js", "e2e/**/*.js", "tests/**/*.{js,jsx}"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
];
