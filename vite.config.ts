import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss()
  ],
  build: {
    // S8: карты исходников в прод-сборку не попадают (их нечем закрыть на сервере, а update.sh выкладывает весь dist)
    sourcemap: false,
  },
  base: '/'
})
