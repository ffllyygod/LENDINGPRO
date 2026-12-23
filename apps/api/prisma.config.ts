import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'node prisma/seed.ts' },
  // Read directly so that `prisma generate` works without a database.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
