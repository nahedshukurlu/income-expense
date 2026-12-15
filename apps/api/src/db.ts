import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.ts';

export type Db = PrismaClient;

export function createDb(connectionString: string): Db {
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString,
      // The pg adapter sends/reads timestamps without an offset, i.e. as UTC wall time.
      // Pin every session to UTC so stored instants are correct regardless of the
      // server's default TimeZone (e.g. Postgres.app uses the Mac's local zone).
      options: '-c TimeZone=UTC',
    }),
  });
}
