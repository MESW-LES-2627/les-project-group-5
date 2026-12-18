import { configDefaults, defineConfig } from 'vitest/config';

// Integration tests end in ".integration.test.ts". They use a real Postgres (TEST_DATABASE_URL),
// so they get their own project: see "Testing" in docs/developer-guide.md.
const INTEGRATION_TESTS = 'packages/server/src/**/*.integration.test.ts';

export default defineConfig({
  test: {
    passWithNoTests: true,
    projects: [
      {
        test: {
          name: 'unit',
          include: ['packages/*/src/**/*.test.ts'],
          exclude: [...configDefaults.exclude, INTEGRATION_TESTS],
        },
      },
      {
        test: {
          name: 'integration',
          include: [INTEGRATION_TESTS],
          // Once, before any integration test: rebuilds the test database from the migrations.
          globalSetup: ['packages/server/src/shared/database/integrationSetup.ts'],
          // All files share one database and empty its tables before each test,
          // so they must run one file at a time, or one file would delete another's rows mid-test.
          fileParallelism: false,
        },
      },
    ],
  },
});
