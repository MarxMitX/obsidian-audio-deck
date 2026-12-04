// ESLint with Obsidian's official rules (eslint-plugin-obsidianmd), the same rule set the
// community plugin scanner builds on. Run from the project root: `npm run lint`.
import { defineConfig, globalIgnores } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';

export default defineConfig([
  globalIgnores(['node_modules', 'main.js', '.test-build', '.demo-vault', '.demo-profile']),
  ...obsidianmd.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          // Configs that are not part of a tsconfig.json (the scripts have scripts/tsconfig.json)
          allowDefaultProject: ['eslint.config.mjs', 'esbuild.config.mjs'],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // node:test returns a promise from test() and describe(); the runner handles them.
    files: ['test/**/*.ts'],
    rules: {
      '@typescript-eslint/no-floating-promises': 'off',
    },
  },
]);
