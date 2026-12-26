import { SeverityNumber } from '@opentelemetry/api-logs';
import { buildApp } from './app.ts';
import { createDb } from './db.ts';
import { loadEnv } from './env.ts';
import { createPostHog } from './lib/posthog.ts';
import { createPostHogLogs } from './lib/posthog-logs.ts';

const env = loadEnv();
const db = createDb(env.DATABASE_URL);
const posthog = createPostHog(env);
const posthogLogs = createPostHogLogs(env);
const app = buildApp({ env, db, posthog, posthogLogger: posthogLogs?.logger });

async function closeGracefully(signal: string): Promise<void> {
  app.log.info(`${signal} received, closing server`);
  posthogLogs?.logger.emit({
    severityNumber: SeverityNumber.INFO,
    severityText: 'INFO',
    body: 'api shutting down',
    attributes: { signal },
  });
  await app.close();
  await posthog?.shutdown(3000).catch(() => {});
  await posthogLogs?.shutdown().catch(() => {});
  await db.$disconnect();
  process.exit(0);
}
process.on('SIGINT', () => void closeGracefully('SIGINT'));
process.on('SIGTERM', () => void closeGracefully('SIGTERM'));

try {
  await app.listen({ port: env.PORT, host: env.HOST });
  posthogLogs?.logger.emit({
    severityNumber: SeverityNumber.INFO,
    severityText: 'INFO',
    body: 'api started',
    attributes: { port: env.PORT },
  });
} catch (err) {
  app.log.error(err);
  posthogLogs?.logger.emit({
    severityNumber: SeverityNumber.ERROR,
    severityText: 'ERROR',
    body: 'api failed to start',
    attributes: { port: env.PORT },
  });
  await posthog?.shutdown(3000).catch(() => {});
  await posthogLogs?.shutdown().catch(() => {});
  await db.$disconnect();
  process.exit(1);
}
