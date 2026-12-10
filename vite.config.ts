import { readFile } from 'node:fs/promises'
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

/** Справочник: `<статья>.md?meta` — только заголовок, описание и h1 из frontmatter (для списков и ссылок без загрузки текста).
 *  Полный текст статьи — отдельным файлом (?url) по fetch: src/spravochnik/translations.ts */
function spravMeta(): Plugin {
  return {
    name: 'zapusk-sprav-meta',
    enforce: 'pre',
    async load(id) {
      const [file, query] = id.split('?')
      if (query !== 'meta' || !file.endsWith('.md')) return null
      const raw = await readFile(file, 'utf-8')
      const head = /^---\n([\s\S]*?)\n---/.exec(raw)?.[1] ?? ''
      const lines = head.split('\n').filter((l) => /^(title|description|h1):/.test(l))
      return `export default ${JSON.stringify(`---\n${lines.join('\n')}\n---\n`)}`
    },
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
      spravMeta(),
    ],
    build: {
      // S8: карты исходников в прод-сборку не попадают (их нечем закрыть на сервере, а update.sh выкладывает весь dist)
      sourcemap: false,
      // CSP font-src 'self' (без data:): шрифты (KaTeX и др.) — всегда отдельными файлами, не data:-ссылками в CSS.
      // Тексты переводов справочника (.md) — тоже файлами: их загружает fetch (src/spravochnik/translations.ts)
      assetsInlineLimit: (file: string) => (/\.(woff2?|ttf|otf|eot|md)$/i.test(file) ? false : undefined),
    },
    base: '/',
  }
})
