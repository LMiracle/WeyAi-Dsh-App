import { defineConfig } from 'vitest/config'

// Tests cover src/core only: plain TypeScript with no uni or DOM globals, so no uni plugin here.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
})
