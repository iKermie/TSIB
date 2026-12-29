import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Preview-only test controls are compiled in only with `vite build --mode previewtest`.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  define: {
    __C4_PREVIEW_TEST__: JSON.stringify(mode === 'previewtest'),
  },
  server: {
    host: '127.0.0.1',
    port: 4173,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
}))
