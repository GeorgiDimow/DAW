import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const apiTarget = process.env.API_PROXY_TARGET ?? 'http://localhost:8000'

export default defineConfig({
  plugins: [react()],
  server: {
    // The browser only talks to this origin, and /auth and /api are forwarded to the API, as the
    // ingress does in the cluster. That way the backend needs no CORS setup.
    proxy: { '/auth': apiTarget, '/api': apiTarget },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
})
