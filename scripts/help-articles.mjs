// «Инструкция» (/help) для скриптов сборки: статьи src/help/content/*.md и записи src/help/changelog/*.md.
// Тот же формат, что разбирает src/help/markdown.ts в браузере. Используют sitemap.mjs, prerender.mjs и help-check.mjs.
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const HELP_DIR = path.join(root, "src/help");
/** Флаги разделов (src/config/features.json): SHOW_OPEN_SOURCE и т. п. */
export const FEATURES = JSON.parse(await readFile(path.join(root, "src/config/features.json"), "utf8"));

/** Флаги сборки, как в src/help/articles.ts */
export const helpFlags = (env = process.env) => ({
  USER_FILES: env.VITE_USER_FILES_ENABLED === "1",
  BILLING: env.VITE_BILLING_ENABLED === "1",
  PROJECTS: env.VITE_PROJECTS_ENABLED === "1",
  OPEN_SOURCE: FEATURES.SHOW_OPEN_SOURCE === true,
});
export const KNOWN_FLAGS = ["USER_FILES", "BILLING", "PROJECTS", "OPEN_SOURCE"];

/** Публичные страницы src/seo/pages.json, видимые в этой сборке (поле flag — как у статей) */
export const visibleSeoPages = (pages, env = process.env) => {
  const flags = helpFlags(env);
  return pages.filter((p) => !p.flag || flags[p.flag] === true);
};

export function parseFrontmatter(source) {
  const text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!match) return { data: null, body: text };
  const data = {};
  for (const line of match[1].split("\n")) {
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line.trim());
    if (kv) data[kv[1]] = kv[2].trim().replace(/^(["'])(.*)\1$/, "$2");
  }
  return { data, body: text.slice(match[0].length) };
}

const TRANSLIT = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch",
  ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};
export const slugify = (text) =>
  text.toLowerCase().split("").map((ch) => TRANSLIT[ch] ?? ch).join("").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "section";

/** Якоря заголовков статьи — как в parseMarkdown (повторы получают -2, -3) */
export function headingIds(body) {
  const used = new Map();
  const ids = [];
  for (const line of body.split("\n")) {
    const m = /^(#{2,3})\s+(.+?)\s*$/.exec(line);
    if (!m) continue;
    const explicit = /\s*\{#([a-z0-9-]+)\}$/.exec(m[2]);
    const text = (explicit ? m[2].slice(0, explicit.index) : m[2]).replace(/\*\*|`/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
    const id = explicit?.[1] ?? slugify(text);
    const n = used.get(id) ?? 0;
    used.set(id, n + 1);
    ids.push(n ? `${id}-${n + 1}` : id);
  }
  return ids;
}

async function readDir(dir) {
  const names = (await readdir(dir).catch(() => [])).filter((n) => n.endsWith(".md")).sort();
  return Promise.all(names.map(async (name) => ({ name, source: await readFile(path.join(dir, name), "utf8") })));
}

/** Все статьи (без фильтра по флагам) */
export async function readHelpArticles() {
  return (await readDir(path.join(HELP_DIR, "content"))).map(({ name, source }) => {
    const { data, body } = parseFrontmatter(source);
    const d = data ?? {};
    return {
      file: `src/help/content/${name}`,
      slug: name.replace(/\.md$/, ""),
      hasFrontmatter: data !== null,
      data: d,
      title: d.title ?? "",
      description: d.description ?? "",
      order: Number(d.order),
      routes: (d.route ?? "").split(",").map((r) => r.trim()).filter(Boolean),
      flag: d.flag ?? "",
      updated: d.updated ?? "",
      body,
      anchors: headingIds(body),
    };
  });
}

export async function readHelpChanges() {
  return (await readDir(path.join(HELP_DIR, "changelog"))).map(({ name, source }) => {
    const { data, body } = parseFrontmatter(source);
    return { file: `src/help/changelog/${name}`, hasFrontmatter: data !== null, data: data ?? {}, body };
  });
}

/** Статьи, видимые в этой сборке */
export async function visibleHelpArticles(env = process.env) {
  const flags = helpFlags(env);
  return (await readHelpArticles()).filter((a) => !a.flag || flags[a.flag] === true);
}

/** Заголовок вкладки статьи — как helpArticleTitle в src/help/seo.ts */
export const helpArticleTitle = (article, brand) => `${article.title} — Инструкция | ${brand}`;

/** Страницы статей для sitemap и пререндера: в формате src/seo/pages.json */
export async function helpSeoPages(brand, env = process.env) {
  return (await visibleHelpArticles(env)).map((a) => ({
    path: `/help/${a.slug}`,
    title: helpArticleTitle(a, brand),
    description: a.description,
    lastmod: a.updated,
    changefreq: "monthly",
    priority: "0.5",
  }));
}
