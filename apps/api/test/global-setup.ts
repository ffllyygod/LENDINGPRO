import { execFileSync } from 'node:child_process';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://lendingpro:lendingpro@localhost:5440/lendingpro_test';

/** Applies the committed migrations to a separate test database, creating it if needed. */
export default function setup(): void {
  if (!new URL(TEST_DATABASE_URL).pathname.endsWith('_test')) {
    throw new Error('The tests delete rows, so the database name must end in "_test".');
  }
  const env = { ...process.env, DATABASE_URL: TEST_DATABASE_URL };
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], { env, stdio: 'pipe' });
}
