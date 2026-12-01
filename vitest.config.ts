import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['{packages,infra,tests,apps,services}/**/*.test.ts', '.kiro/hooks/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/cdk.out/**'],
    testTimeout: 30000,
  },
});
