import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  server: {
    watch: {
      ignored: ['**/src-tauri/**', '**/.agents/**'],
    },
  },
  build: {
    outDir: 'target/frontend-dist',
    emptyOutDir: true,
  },
  plugins: [react()],
})
