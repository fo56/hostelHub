import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    // Integration tests start an in-memory MongoDB and hash passwords.
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
