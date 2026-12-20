import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'public/css/**',
      'public/spa/**',
      // Vendored techa-ui source kept in its compiled form by contract.
      'web/src/components/techa/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      'data/**',
    ],
  },
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
);
