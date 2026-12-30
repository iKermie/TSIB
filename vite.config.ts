import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Preview-only test controls are compiled in only with `vite build --mode previewtest`.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  define: {
    __C4_PREVIEW_TEST__: JSON.stringify(mode === 'previewtest'),
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/recharts') || id.includes('node_modules/d3-')) return 'vendor-charts'
          if (id.includes('node_modules/react')) return 'vendor-react'
          if (id.includes('src/data/casesCatalog.json')) return 'data-cases'
          if (id.includes('src/data/stack.json')) return 'data-stack'
          if (id.includes('src/views/Stackcade') || id.includes('PlaneLanding') || id.includes('DrivingRange') || id.includes('StackcadeWheel')) return 'stackcade'
        },
      },
    },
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
