import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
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

/** Справочник: frontmatter статей (content, content-en, content-zh) разбирается построчно «ключ: значение»
 *  (src/spravochnik/frontmatter.ts, scripts/spravochnik-pages.mjs). Ошибка в файле — пустой заголовок на сайте без
 *  предупреждения, поэтому сборка (и dev-сервер) проверяет файлы и падает с понятным сообщением. */
const SPRAV_DIR = fileURLToPath(new URL('./src/spravochnik/', import.meta.url))
const SPRAV_REQUIRED = ['title', 'description', 'h1']

/** original — русский оригинал (content/): только в нём допустимы флаги страницы reviewed и indexable */
function checkSpravFrontmatter(file: string, raw: string, original = true): string[] {
  const where = path.relative(process.cwd(), file)
  if (raw.includes('\r')) return [`${where}: переводы строк CRLF (\\r\\n) — сохраните файл с LF`]
  const m = /^---\n([\s\S]*?)\n---(\n|$)/.exec(raw)
  if (!m) return [`${where}: нет frontmatter — файл должен начинаться с «---», блок закрывается строкой «---»`]
  const errors: string[] = []
  const seen = new Map<string, string>()
  m[1].split('\n').forEach((line, i) => {
    const at = `${where}:${i + 2}`
    if (!line.trim() || line.trimStart().startsWith('#')) return
    const kv = /^([A-Za-z_][\w-]*):(?:\s(.*))?$/.exec(line)
    if (!kv) {
      errors.push(`${at}: строка «${line.trim().slice(0, 60)}» — не «ключ: значение»; многострочный YAML (продолжение с отступом, списки) не поддерживается`)
      return
    }
    const [, key, value = ''] = kv
    const v = value.trim()
    if (seen.has(key)) errors.push(`${at}: поле ${key} повторяется`)
    if (/^[|>][+-]?\d*$/.test(v)) errors.push(`${at}: ${key} — многострочное значение YAML (${v}) не поддерживается, запишите в одну строку в кавычках`)
    let text = v
    if (v.startsWith('"')) {
      try { text = JSON.parse(v) as string } catch { errors.push(`${at}: ${key} — кавычки не закрыты или неверное экранирование (значение должно быть одной строкой JSON)`) }
    }
    seen.set(key, text)
    if (key === 'indexable') {
      if (!original) errors.push(`${at}: indexable задаётся только в русском оригинале (content/), в переводе его не пишут`)
      else if (text !== 'true' && text !== 'false') errors.push(`${at}: indexable — только true или false (сейчас «${text}»)`)
    }
  })
  for (const key of SPRAV_REQUIRED) {
    if (!seen.has(key)) errors.push(`${where}: во frontmatter нет поля ${key}`)
    else if (!seen.get(key)!.trim()) errors.push(`${where}: поле ${key} пустое`)
  }
  return errors
}

async function checkSpravContent(): Promise<void> {
  const dirs = (await readdir(SPRAV_DIR, { withFileTypes: true })).filter((d) => d.isDirectory() && /^content(-|$)/.test(d.name))
  const errors: string[] = []
  for (const d of dirs) {
    for (const section of await readdir(path.join(SPRAV_DIR, d.name), { withFileTypes: true })) {
      if (!section.isDirectory()) continue
      const dir = path.join(SPRAV_DIR, d.name, section.name)
      for (const f of (await readdir(dir)).filter((n) => n.endsWith('.md'))) {
        errors.push(...checkSpravFrontmatter(path.join(dir, f), await readFile(path.join(dir, f), 'utf-8'), d.name === 'content'))
      }
    }
  }
  if (errors.length) throw new Error(`Справочник: ошибки frontmatter (${errors.length}):\n  ${errors.join('\n  ')}`)
}

/** `<статья>.md?meta` — только заголовок, описание и h1 из frontmatter (для списков и ссылок без загрузки текста).
 *  Полный текст статьи — отдельным файлом (?url) по fetch: src/spravochnik/translations.ts */
function spravMeta(): Plugin {
  return {
    name: 'zapusk-sprav-meta',
    enforce: 'pre',
    buildStart: checkSpravContent,
    async load(id) {
      const [file, query] = id.split('?')
      if (query !== 'meta' || !file.endsWith('.md')) return null
      const raw = await readFile(file, 'utf-8')
      const errors = checkSpravFrontmatter(file, raw, !/[\\/]content-[a-z]+[\\/]/.test(file))
      if (errors.length) this.error(errors.join('\n'))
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
