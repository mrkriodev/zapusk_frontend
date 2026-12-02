import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Отдельное приложение панели администратора (admin.zapusk.io).
// Сборка: npm run build:admin → admin/dist
const root = fileURLToPath(new URL('.', import.meta.url))

// Локальная разработка с настоящим API: /api → <ADMIN_API_PROXY>/v1 (как nginx на admin.zapusk.io)
const apiTarget = process.env.ADMIN_API_PROXY || 'http://localhost:8089'
const proxy = {
  '/api': { target: apiTarget, changeOrigin: true, rewrite: (p: string) => p.replace(/^\/api/, '/v1') },
}

export default defineConfig({
  root,
  base: '/',
  plugins: [react(), tailwindcss()],
  // .env-файлы берём из корня репозитория, как у основного сайта
  envDir: fileURLToPath(new URL('..', import.meta.url)),
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // S8: карты исходников в прод-сборку не попадают (admin/dist выкладывается целиком)
    sourcemap: false,
    // three.js в чанке 3D-просмотра (грузится лениво)
    chunkSizeWarningLimit: 700,
  },
  server: { port: 5174, proxy },
  preview: { port: 4174, proxy },
})
