#!/usr/bin/env node
// SEO этап 1, п. 3: sitemap.xml при сборке (после vite build, до пререндера).
// Публичные страницы — из src/seo/pages.json и статьи «Инструкции» (src/help/content/*.md), главная справочника и статьи с indexable (по умолчанию true) — из src/spravochnik/content. Опубликованные модели Моделплейса — из API на момент сборки,
// если API ответил за SITEMAP_API_TIMEOUT_MS; иначе карта собирается без них, сборка не падает.
// Отключить запрос к API: SITEMAP_MODELS=0.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { helpSeoPages, visibleSeoPages } from "./help-articles.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, process.env.DIST_DIR || "dist");
const seo = JSON.parse(await readFile(path.join(root, "src/seo/pages.json"), "utf8"));
const api = (process.env.VITE_API_URL || "https://zapusk.io/api").replace(/\/$/, "");
const timeout = Number(process.env.SITEMAP_API_TIMEOUT_MS || 8000);
const today = new Date().toISOString().slice(0, 10);

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const loc = (p) => seo.origin + (p === "/" ? "/" : p);

// Статьи «Инструкции» (src/help/content) — без статей, скрытых флагами этой сборки; lastmod — поле updated
const help = await helpSeoPages(seo.brand);
// langs — языки с версией страницы (кроме ru) по адресу ?lang=: ссылки xhtml:link hreflang, как в <head> страницы.
// Главная «/» — на ru/en/zh (пререндер index.en.html, index.zh.html)
const HOME_LANGS = ["en", "zh"];
const urls = [...visibleSeoPages(seo.pages), ...help].map((p) => ({ loc: loc(p.path), lastmod: p.lastmod || today, changefreq: p.changefreq, priority: p.priority,
  langs: p.path === "/" ? HOME_LANGS : null }));

// Справочник: главная и статьи с indexable (reviewed — служебная отметка, на карту не влияет); разделы — noindex, follow — не идут
const { spravochnikPages } = await import("./spravochnik-pages.mjs");
const sprav = (await spravochnikPages()).filter((p) => p.indexable);
for (const p of sprav) urls.push({ loc: loc(p.path), lastmod: p.updated || today, changefreq: "monthly", priority: p.path === "/spravochnik" ? "0.7" : "0.6", langs: p.langs });
console.log(`[sitemap] страницы справочника: ${sprav.length}`);

async function fetchModels() {
  if (process.env.SITEMAP_MODELS === "0") return [];
  const out = [];
  const size = 50;
  for (let page = 1; page <= 100; page++) {
    const res = await fetch(`${api}/modelplace/listings?page=${page}&page_size=${size}&lang=ru`, { signal: AbortSignal.timeout(timeout), headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const items = Array.isArray(data?.items) ? data.items : [];
    for (const it of items) {
      if (!it?.id) continue;
      const updated = it.updated_at || it.published_at;
      out.push({ loc: `${seo.origin}/modelplace/${encodeURIComponent(it.id)}`, lastmod: updated ? String(updated).slice(0, 10) : today, changefreq: "weekly", priority: "0.6" });
    }
    if (items.length < size || page * size >= Number(data.total ?? 0)) break;
  }
  return out;
}

try {
  const models = await fetchModels();
  const seen = new Set(urls.map((u) => u.loc));
  for (const m of models) if (!seen.has(m.loc)) { seen.add(m.loc); urls.push(m); }
  console.log(`[sitemap] модели Моделплейса: ${models.length}`);
} catch (e) {
  console.warn(`[sitemap] модели Моделплейса не добавлены (${e.message}) — в карте только страницы из pages.json`);
}

// hreflang ru (без параметра), en/zh (?lang=) — только языки с переводом, x-default — русская версия
const alternates = (u) => !u.langs ? "" : [["ru", u.loc], ...u.langs.map((l) => [l, `${u.loc}?lang=${l}`]), ["x-default", u.loc]]
  .map(([l, href]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${esc(href)}"/>`).join("");
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Генерируется при сборке: scripts/sitemap.mjs. Не редактировать руками — тексты и список страниц в src/seo/pages.json -->
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.map((u) => `  <url><loc>${esc(u.loc)}</loc><lastmod>${u.lastmod}</lastmod><changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority>${alternates(u)}</url>`).join("\n")}
</urlset>
`;
await writeFile(path.join(dist, "sitemap.xml"), xml);
console.log(`[sitemap] dist/sitemap.xml: ${urls.length} адресов`);
