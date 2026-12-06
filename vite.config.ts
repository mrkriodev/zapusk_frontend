import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/** SEO: мета-теги подтверждения прав в Яндекс Вебмастере и Google Search Console.
 *  Коды — из VITE_YANDEX_VERIFICATION и VITE_GOOGLE_SITE_VERIFICATION при сборке; пусто — тег не добавляется. */
function siteVerification(env: Record<string, string>): Plugin {
  const tags = [
    ['yandex-verification', env.VITE_YANDEX_VERIFICATION],
    ['google-site-verification', env.VITE_GOOGLE_SITE_VERIFICATION],
  ].filter(([, content]) => content?.trim())
  return {
    name: 'zapusk-site-verification',
    transformIndexHtml: () => tags.map(([name, content]) => ({ tag: 'meta', attrs: { name, content: content.trim() }, injectTo: 'head' as const })),
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env } as Record<string, string>
  return {
    plugins: [
      react(),
      tailwindcss(),
      siteVerification(env),
    ],
    build: {
      // S8: карты исходников в прод-сборку не попадают (их нечем закрыть на сервере, а update.sh выкладывает весь dist)
      sourcemap: false,
    },
    base: '/',
  }
})
