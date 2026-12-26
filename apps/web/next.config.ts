import { withSerwist } from '@serwist/turbopack';
import type { NextConfig } from 'next';

// Server-only: where the Fastify API lives. The browser never talks to it directly —
// every /api/v1/* request goes through this rewrite, so auth cookies stay first-party.
const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  // The app is client-rendered behind auth (data comes from TanStack Query), so
  // Cache Components / PPR from the template add constraints without benefit here.
  transpilePackages: ['@expense/shared'],
  poweredByHeader: false,
  // PostHog's endpoints end with a slash (/ingest-xr/e/); don't redirect them.
  skipTrailingSlashRedirect: true,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  async rewrites() {
    return [
      { source: '/api/v1/:path*', destination: `${API_ORIGIN}/api/v1/:path*` },
      // PostHog (EU) reverse proxy. Assets have their own host, so they go before the catch-all.
      {
        source: '/ingest-xr/static/:path*',
        destination: 'https://eu-assets.i.posthog.com/static/:path*',
      },
      {
        source: '/ingest-xr/array/:path*',
        destination: 'https://eu-assets.i.posthog.com/array/:path*',
      },
      { source: '/ingest-xr/:path*', destination: 'https://eu.i.posthog.com/:path*' },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ];
  },
};

export default withSerwist(nextConfig);
