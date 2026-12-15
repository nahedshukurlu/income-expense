import { buildApp } from './app.ts';
import { createDb } from './db.ts';
import { loadEnv } from './env.ts';

const env = loadEnv();
const db = createDb(env.DATABASE_URL);
const app = buildApp({ env, db });

async function closeGracefully(signal: string): Promise<void> {
  app.log.info(`${signal} received, closing server`);
  await app.close();
  await db.$disconnect();
  process.exit(0);
}
process.on('SIGINT', () => void closeGracefully('SIGINT'));
process.on('SIGTERM', () => void closeGracefully('SIGTERM'));

try {
  await app.listen({ port: env.PORT, host: env.HOST });
} catch (err) {
  app.log.error(err);
  await db.$disconnect();
  process.exit(1);
}
