#!/usr/bin/env node
// SEO этап 1, п. 1 и 4: статический HTML публичных страниц после vite build.
//
// Как работает: поднимаем vite preview над dist, открываем каждую публичную страницу из src/seo/pages.json
// (и каждую статью «Инструкции» из src/help/content) в headless Chromium (puppeteer), ждём <h1> и мета-теги от <Seo> и сохраняем готовый DOM:
//   /            → dist/index.html
//   /factory     → dist/factory/index.html  (nginx: try_files $uri $uri/index.html)
//   неизвестный  → dist/404.html            (nginx: error_page 404)
//   /?lang=en|zh  → dist/index.en.html, dist/index.zh.html — главная на языке (title, description, canonical, hreflang)
//   /spravochnik/…?lang=en|zh → dist/spravochnik/…/index.en.html, index.zh.html — версии справочника на языке
//                  (html lang, title, canonical, hreflang, JSON-LD на этом языке; nginx: map $arg_lang и location = / в nginx.conf)
// Исходная оболочка SPA без контента сохраняется как dist/spa.html — её nginx отдаёт приватным маршрутам
// (/profile, /account/*, /studio, /factory/vendor*) и карточкам /modelplace/:id (они рендерятся в браузере).
// dist/p.html — та же оболочка с meta referrer=no-referrer и robots=noindex для /p/{token} (P5).
// Приложение монтируется через createRoot и просто перерисовывает готовую разметку — гидратации нет, рассинхрона тоже.
//
// Переменные:
//   PRERENDER=0                 — пропустить пререндер (быстрая локальная сборка; в dist останется только SPA)
//   PUPPETEER_EXECUTABLE_PATH   — свой Chromium (в Docker на Alpine: /usr/bin/chromium-browser)
//   PRERENDER_API=0             — не пускать запросы к API при пререндере (страницы с данными сохранятся без них)
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { helpSeoPages } from "./help-articles.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const seo = JSON.parse(await readFile(path.join(root, "src/seo/pages.json"), "utf8"));
const NOT_FOUND = "/__prerender-404__";
// Справочник: все страницы из src/spravochnik/content (и индексируемые, и indexable: false — те с noindex)
const { spravochnikPages } = await import("./spravochnik-pages.mjs");
const sprav = await spravochnikPages();
const NOT_FOUND_TITLE = `Страница не найдена | ${seo.brand}`;

if (process.env.PRERENDER === "0") {
  console.warn("[prerender] PRERENDER=0 — пропущено: публичные страницы останутся пустой SPA-оболочкой");
  process.exit(0);
}

const shellPath = path.join(dist, "index.html");
const shell = await readFile(shellPath, "utf8");
if (!shell.includes('<div id="root"></div>')) {
  console.error("[prerender] dist/index.html уже пререндерен — сначала vite build");
  process.exit(1);
}
// Оболочка для маршрутов без пререндера: без canonical и og:url главной (их выставит <Seo> в браузере)
const spa = shell
  .replace(/\s*<link rel="canonical"[^>]*>/, "")
  .replace(/\s*<meta property="og:url"[^>]*>/, "");
await writeFile(path.join(dist, "spa.html"), spa);
// P5: оболочка для /p/{token} (проект по внешней ссылке): токен в адресе — noindex и no-referrer уже в HTML,
// до загрузки шрифтов и скриптов (дублирует заголовки nginx X-Robots-Tag и Referrer-Policy)
const P_META = '<meta name="referrer" content="no-referrer" />\n    <meta name="robots" content="noindex, nofollow" />';
const pShell = spa.replace(/(<meta charset="UTF-8" \/>)/, `$1\n    ${P_META}`);
if (pShell === spa) {
  console.error("[prerender] p.html: не найден <meta charset> в оболочке");
  process.exit(1);
}
await writeFile(path.join(dist, "p.html"), pShell);

const { preview } = await import("vite");
const puppeteer = (await import("puppeteer")).default;

const server = await preview({
  root,
  logLevel: "warn",
  preview: { port: 0, host: "127.0.0.1", strictPort: false, open: false },
});
const address = server.httpServer.address();
const origin = `http://127.0.0.1:${address.port}`;

const browser = await puppeteer.launch({
  headless: true,
  // Без переменной — Chromium, который puppeteer скачал при npm install
  executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
});

const apiBase = (process.env.VITE_API_URL || "https://zapusk.io/api").replace(/\/$/, "");
const allowApi = process.env.PRERENDER_API !== "0";

// API не отдаёт CORS для локального адреса пререндера, поэтому GET-запросы страницы выполняем из Node
// и возвращаем браузеру с разрешающими заголовками. Изменяющие запросы (POST и т. п.) не отправляем.
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET, OPTIONS" };
async function proxyApi(req) {
  if (req.method() === "OPTIONS") return req.respond({ status: 204, headers: CORS, body: "" });
  if (req.method() !== "GET") return req.abort();
  try {
    const headers = { ...req.headers() };
    delete headers.origin;
    delete headers.referer;
    const res = await fetch(req.url(), { headers, signal: AbortSignal.timeout(15_000) });
    const body = Buffer.from(await res.arrayBuffer());
    await req.respond({ status: res.status, headers: { ...CORS, "content-type": res.headers.get("content-type") || "application/json" }, body });
  } catch (e) {
    apiFailures.add(`${new URL(req.url()).pathname}: ${e.message}`);
    await req.abort().catch(() => {});
  }
}
const apiFailures = new Set();

// Версия справочника на en/zh: ждём, пока h1 и title переведутся (словарь и чанк перевода грузятся лениво)
const CYRILLIC = /[А-Яа-яЁё]/;
const translatedReady = () => !/[А-Яа-яЁё]/.test(document.title + (document.querySelector("h1")?.textContent || ""));

async function render(route, expectedTitle, lang = "ru") {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.evaluateOnNewDocument(() => {
    window.__PRERENDER__ = true;
    try { localStorage.clear(); } catch { /* нет доступа */ }
  });
  await page.setRequestInterception(true);
  page.on("request", (req) => {
    const url = req.url();
    if (url.startsWith(origin) || url.startsWith("data:") || url.startsWith("blob:")) return req.continue();
    if (allowApi && url.startsWith(apiBase + "/")) return proxyApi(req);
    // Сторонние адреса (Метрика, шрифты и т. п.) при пререндере не нужны
    return req.abort();
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(origin + route, { waitUntil: "networkidle0", timeout: 60_000 });
  await page.waitForSelector("h1", { timeout: 30_000 });
  if (lang === "ru") await page.waitForFunction((t) => document.title === t, { timeout: 15_000 }, expectedTitle).catch(() => {});
  else await page.waitForFunction(translatedReady, { timeout: 15_000 }).catch(() => {});
  // Ждём, пока уйдут индикаторы загрузки (документы /legal/*, данные каталога); не дождались — сохраняем как есть
  await page.waitForFunction(() => !/Загрузка…|Загружаем…/.test(document.body.innerText) && !document.querySelector('[aria-busy="true"]'), { timeout: 15_000 })
    .catch(() => console.warn(`[prerender] ${route}: индикатор загрузки не исчез за 15 с`));
  // Даём дорисоваться ленивым блокам и данным
  await new Promise((r) => setTimeout(r, 300));

  let html = await page.evaluate((lang) => {
    const doc = document.documentElement.cloneNode(true);
    doc.removeAttribute("data-theme");
    doc.setAttribute("lang", lang);
    // Скрипты, вставленные в рантайме (кроме исходных из index.html и JSON-LD), не сохраняем — их снова подключит приложение
    doc.querySelectorAll("script").forEach((s) => {
      const src = s.getAttribute("src") || "";
      const original = src === "/boot.js" || (s.type === "module" && src.startsWith("/assets/"));
      // Структурированные данные (src/seo/JsonLd.tsx) остаются в статическом HTML для поисковиков
      if (s.type === "application/ld+json") return;
      if (!original) s.remove();
    });
    return "<!doctype html>\n" + doc.outerHTML;
  }, lang);
  const title = await page.title();
  // Vite вставляет modulepreload ленивых чанков с полным адресом локального сервера — делаем пути относительными
  html = html.split(origin).join("");
  await page.close();
  if (errors.length) console.warn(`[prerender] ${route}: ошибки на странице: ${errors.join(" | ")}`);
  return { html, title };
}

const results = [];
let failed = false;
try {
  // Статьи «Инструкции» — как публичные страницы: заголовок вкладки из frontmatter (scripts/help-articles.mjs)
  const help = await helpSeoPages(seo.brand);
  // Страницы, скрытые флагом (например, /open-source), пререндерим всё равно: по прямой ссылке — 200, в sitemap их нет, robots=noindex
  const jobs = [...seo.pages, ...help, ...sprav].map((p) => [p.path, p.title, "ru"]).concat([[NOT_FOUND, NOT_FOUND_TITLE, "ru"]]);
  // Справочник на en/zh: только страницы с переводом (как hreflang); заголовок проверяем на отсутствие кириллицы
  for (const p of sprav) for (const lang of p.langs) jobs.push([p.path, null, lang]);
  // Главная «/» на en/zh — как статьи справочника
  for (const lang of ["en", "zh"]) jobs.push(["/", null, lang]);
  for (const [route, expected, lang] of jobs) {
    try {
      results.push({ route, expected, lang, ...(await render(lang === "ru" ? route : `${route}?lang=${lang}`, expected, lang)) });
    } catch (e) {
      console.error(`[prerender] FAIL ${route}: ${e.message}`);
      failed = true;
    }
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

for (const r of results) {
  const h1 = (r.html.match(/<h1[\s>]/g) || []).length;
  const h1Text = (/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(r.html) || [])[1] || "";
  const ok = h1 >= 1 && (r.lang === "ru" ? r.title === r.expected : !CYRILLIC.test(r.title + h1Text.replace(/<[^>]+>/g, "")));
  if (!ok) failed = true;
  const index = r.lang === "ru" ? "index.html" : `index.${r.lang}.html`;
  const file = r.route === NOT_FOUND ? "404.html" : r.route === "/" ? index : path.join(r.route.slice(1), index);
  const target = path.join(dist, file);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, r.html);
  console.log(`[prerender] ${ok ? "ok  " : "FAIL"} ${r.route.padEnd(26)} → dist/${file}  h1=${h1}  title="${r.title}"${ok ? "" : r.lang === "ru" ? `  (ожидали "${r.expected}")` : `  (ожидали ${r.lang} без кириллицы)`}`);
}
if (failed) {
  console.error("[prerender] часть страниц собралась без <h1> или с неверным <title> — сборка остановлена");
  process.exit(1);
}
