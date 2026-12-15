import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Prisma CLI config (migrate, generate, seed). The runtime client gets its
// connection string from src/env.ts instead.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Fallback lets `prisma generate` run without a database (e.g. in CI installs).
    url: process.env.DATABASE_URL ?? 'postgresql://placeholder@localhost:5432/placeholder',
  },
});
