import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { devApi } from './devApi.ts'

export default defineConfig({
  plugins: [react(), devApi()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
