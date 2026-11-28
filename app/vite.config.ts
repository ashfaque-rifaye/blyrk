import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    host: true,
    port: 5173,
    // The glasses app calls /api/*; in dev that is the Blyrk server.
    proxy: {
      '/api': { target: 'http://127.0.0.1:8790', changeOrigin: true },
      '/audio': { target: 'http://127.0.0.1:8790', changeOrigin: true },
      '/console': { target: 'http://127.0.0.1:8790', changeOrigin: true },
    },
  },
  build: { target: 'esnext' },
})
