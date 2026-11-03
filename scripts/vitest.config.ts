import { defineConfig } from 'vitest/config';

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://qima:qima@localhost:5432/qima_test';
process.env.TEST_DATABASE_URL = TEST_DATABASE_URL;

export default defineConfig({
  test: {
    env: { TEST_DATABASE_URL },
    globalSetup: ['./vitest.global-setup.ts'],
  },
});
