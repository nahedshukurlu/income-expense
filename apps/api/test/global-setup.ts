import { execSync } from 'node:child_process';
import 'dotenv/config';

/** Applies migrations to the dedicated test database before integration tests run. */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL is not set (see README → Local setup).');
  const dbName = new URL(url).pathname.slice(1);
  if (!dbName.endsWith('_test')) {
    throw new Error(
      `Refusing to run integration tests against "${dbName}": database name must end with _test.`,
    );
  }
  try {
    execSync('pnpm exec prisma migrate deploy', {
      env: { ...process.env, DATABASE_URL: url, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
      stdio: 'inherit',
    });
  } catch {
    throw new Error(
      `Could not migrate the test database "${dbName}". Is Postgres running and created?\n` +
        '  brew services start postgresql@17 && pnpm db:setup',
    );
  }
}
