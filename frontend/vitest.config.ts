import path from 'node:path'
import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

export default mergeConfig(
  viteConfig,
  defineConfig({
    // Tests live in ./tests (mirroring ./src); their shared helpers import as @tests/…
    resolve: {
      alias: { '@tests': path.resolve(import.meta.dirname, './tests') },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./tests/setup.ts'],
      include: ['tests/**/*.test.{ts,tsx}'],
      restoreMocks: true,
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{ts,tsx}'],
        // components/ui is shadcn-generated vendor code.
        exclude: ['src/main.tsx', 'src/components/ui/**', 'src/**/*.d.ts'],
        reporter: ['text', 'html', 'lcov'],
        thresholds: { lines: 90, functions: 90, branches: 85, statements: 90 },
      },
    },
  }),
)
