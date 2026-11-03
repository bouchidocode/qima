import { migrateDatabase } from '@qima/db/migrate';

/** Migrates the integration-test database once, before any test file runs. */
export default async function setup() {
  if (process.env.TEST_DATABASE_URL) await migrateDatabase(process.env.TEST_DATABASE_URL);
}
