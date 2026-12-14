import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Exercise the real CSS text embedded in exported archives.
    css: { include: [/default-document\.css/] },
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
  },
})
