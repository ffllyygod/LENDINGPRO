import eslint from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores([
    '**/dist/',
    '**/.next/',
    '**/.vercel/',
    '**/generated/',
    '**/coverage/',
    '**/next-env.d.ts',
  ]),
  eslint.configs.recommended,
  {
    files: ['apps/api/**/*.ts'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/consistent-type-imports': ['error', { disallowTypeAnnotations: false }],
      '@typescript-eslint/no-extraneous-class': 'off',
    },
  },
  { files: ['e2e/**/*.ts', '*.ts'], extends: [tseslint.configs.recommended] },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    extends: [tseslint.configs.recommended, nextVitals],
    settings: { next: { rootDir: 'apps/web' } },
  },
);
