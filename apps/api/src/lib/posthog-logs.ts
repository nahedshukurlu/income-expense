import type { Logger } from '@opentelemetry/api-logs';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchLogRecordProcessor, LoggerProvider } from '@opentelemetry/sdk-logs';
import type { Env } from '../env.ts';

export interface PostHogLogs {
  logger: Logger;
  /** Flushes buffered records; call once, at shutdown. */
  shutdown: () => Promise<void>;
}

/**
 * A dedicated OTLP log exporter for PostHog Logs. Only records emitted through this logger are
 * exported; the Fastify logger is untouched. Null when PostHog is not configured
 * (`createPostHog` already warns about the missing variable).
 */
export function createPostHogLogs(env: Env): PostHogLogs | null {
  const { NODE_ENV, POSTHOG_PROJECT_TOKEN: token, POSTHOG_HOST: host } = env;
  if (!token || !host) return null;

  try {
    const provider = new LoggerProvider({
      resource: resourceFromAttributes({
        'service.name': 'expense-api',
        'deployment.environment': NODE_ENV,
      }),
      processors: [
        new BatchLogRecordProcessor({
          exporter: new OTLPLogExporter({
            url: `${host.replace(/\/+$/, '')}/i/v1/logs`,
            headers: { Authorization: `Bearer ${token}` },
            timeoutMillis: 3000,
          }),
        }),
      ],
    });
    return {
      logger: provider.getLogger('expense-api'),
      shutdown: () => provider.shutdown(),
    };
  } catch (err) {
    console.warn('PostHog log export could not be set up', err);
    return null;
  }
}
