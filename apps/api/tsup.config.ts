import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  // Workspace package ships TypeScript source; bundle it (and its deps) into the API build.
  noExternal: ['@expense/shared', 'date-fns', '@date-fns/tz'],
});
