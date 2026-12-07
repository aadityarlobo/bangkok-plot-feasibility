// The full sweep (src/engine/__tests__/sweep/full.sweep.ts) runs on its own: `npm run sweep`.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.sweep.ts'],
  },
});
