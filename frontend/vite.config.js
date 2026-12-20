import { defineConfig } from 'vite'
import { readFile } from 'node:fs/promises'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react(), {
    name: 'local-forecast',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/forecast.json', async (_, res) => {
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Content-Type', 'application/json')
        try {
          res.end(await readFile(new URL('../.forecast/forecast.json', import.meta.url)))
        } catch {
          res.statusCode = 503
          res.end('{}')
        }
      })
    },
  }],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/tests/setup.js',
  },
  server: {
    proxy: {
      '/admin/': { target: 'http://localhost:8000' },
      ...(process.env.FORECAST_PREVIEW ? {
        '^/api/(current|timetable)/': {
          target: 'https://basen.bialystok.pl', changeOrigin: true,
          configure(proxy) {
            proxy.on('proxyReq', req => req.removeHeader('cookie'))
            proxy.on('proxyRes', res => { delete res.headers['set-cookie'] })
          },
        },
      } : {}),
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
      '/update_chart': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
      '/get_date_data': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
      '/chatbot': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
})
