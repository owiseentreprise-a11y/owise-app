import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  {
    rules: {
      // Supabase queries return untyped data — treat as warning until generated types are added
      '@typescript-eslint/no-explicit-any': 'warn',

      /* Un nom qui commence par « _ » dit « je sais, je ne m'en sers pas ».
         C'est la façon d'écarter une clé d'un objet :
         `const { departement: _d, ...reste } = … `. Sans cette règle, le
         projet signalait comme oubli ce qui est au contraire explicite. */
      '@typescript-eslint/no-unused-vars': ['warn', {
        varsIgnorePattern: '^_', argsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_',
      }],
    },
  },
]);

export default eslintConfig;
