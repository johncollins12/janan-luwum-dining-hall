import { defineConfig } from 'vitest/config';

// Database suite: one file at a time, because several tests measure real lock contention.
export default defineConfig({
  test: {
    include: ['tests/db/**/*.test.js'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
