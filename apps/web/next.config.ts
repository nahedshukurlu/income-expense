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
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${API_ORIGIN}/api/v1/:path*` }];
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
