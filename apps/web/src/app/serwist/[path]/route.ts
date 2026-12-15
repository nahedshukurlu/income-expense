import { randomUUID } from 'node:crypto';
import { createSerwistRoute } from '@serwist/turbopack';

// A new revision per build so updated app-shell pages replace the cached ones.
const revision = process.env.VERCEL_GIT_COMMIT_SHA ?? randomUUID();

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute(
  {
    swSrc: 'src/app/sw.ts',
    useNativeEsbuild: true,
    // App shell: every screen works offline once the service worker is installed.
    additionalPrecacheEntries: [
      '/',
      '/archive',
      '/trends',
      '/categories',
      '/settings',
      '/login',
      '/register',
      '/~offline',
    ].map((url) => ({ url, revision })),
  },
);
