import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readdirSync } from 'node:fs'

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

/** Справочник: какие статьи переведены — src/spravochnik/content-<lang>/<раздел>/<slug>.md → ["<раздел>/<slug>"].
 *  Нужен до загрузки чанка перевода: hreflang статьи — только на языки, где перевод есть (src/spravochnik/translations.ts). */
function spravTranslations(): Record<'en' | 'zh', string[]> {
  const list = (lang: string) => {
    const dir = `src/spravochnik/content-${lang}`
    return readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory())
      .flatMap((d) => readdirSync(`${dir}/${d.name}`).filter((f) => f.endsWith('.md')).map((f) => `${d.name}/${f.slice(0, -3)}`))
      .sort()
  }
  return { en: list('en'), zh: list('zh') }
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
      // CSP font-src 'self' (без data:): шрифты (KaTeX и др.) — всегда отдельными файлами, не data:-ссылками в CSS
      assetsInlineLimit: (file: string) => (/\.(woff2?|ttf|otf|eot)$/i.test(file) ? false : undefined),
    },
    base: '/',
    define: { __SPRAV_TRANSLATIONS__: JSON.stringify(spravTranslations()) },
  }
})
