import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
export default defineConfig({
  define: { 'import.meta.env.BTO_PUBLIC': JSON.stringify(!!process.env.BTO_CLOUD) },
  publicDir: process.env.BTO_CLOUD ? '.cloud/public' : 'public',
  plugins: [react(), tailwind()],
  build: {
    rollupOptions: {
      output: { manualChunks: { flow: ['@xyflow/react'] } },
    },
  },
  server: { fs: { deny: ['.env', '**/.git/**', '**/.local/**', '**/*.sqlite*'] } },
})
