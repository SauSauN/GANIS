// Analyse du code de l'interface (`npm run lint`).
// TypeScript et React : règles recommandées, plus celles des hooks
// (`react-hooks/exhaustive-deps`, déjà citée dans le code).
import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "src-tauri", "node_modules", "vendor", "playwright-report", "test-results", "supabase"] },
  {
    files: ["src/**/*.{ts,tsx}", "tests/**/*.ts", "*.config.ts"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      // Voulus : caractères de contrôle et espaces insécables dans les
      // expressions qui nettoient ou mettent en page le texte.
      "no-control-regex": "off",
      "no-irregular-whitespace": ["error", { skipStrings: true, skipComments: true, skipRegExps: true, skipTemplates: true, skipJSXText: true }],
      // Valeur initiale d'une variable remplie dans un `try` : lisible, pas une erreur.
      "no-useless-assignment": "off",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }],
    },
  },
  // Playwright exige un motif `{}` quand un crochet n'utilise aucune fixture.
  { files: ["tests/**/*.ts"], rules: { "no-empty-pattern": "off" } },
);
