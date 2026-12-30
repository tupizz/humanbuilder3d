import { defineConfig } from 'vitest/config'
import Longest from './tools/sequence.ts'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'tools/**/*.test.ts'],
    setupFiles: ['tools/known.ts'],
    // the Mac is shared: a test that takes 2 s alone takes 10 beside others
    testTimeout: 60_000,
    maxWorkers: 4,
    sequence: { sequencer: Longest },
  },
})
