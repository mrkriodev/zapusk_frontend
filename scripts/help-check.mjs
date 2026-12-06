#!/usr/bin/env node
// npm run help:check — проверка «Инструкции» (src/help, README там же).
//
// 1. Покрытие: у каждого маршрута src/navigation/AppRouter.tsx есть статья (поле route) или явное исключение
//    в src/help/route-exceptions.json. Маршрут статьи, которого нет в роутере, — тоже ошибка (статья устарела).
// 2. Статьи и «Что нового»: обязательные поля frontmatter, длина заголовка вкладки и описания для поиска,
//    ссылки на статьи и разделы (#якорь) существуют, ссылки на страницы платформы ведут на настоящие маршруты.
//    Ссылки проверяются для каждого набора флагов: статья без флага не может ссылаться на статью, скрытую флагом.
// 3. В PR: если меняются src/pages/** или маршруты (AppRouter.tsx), а src/help/** — нет, проверка падает.
//    Обойти — только меткой no-docs на PR. База — GITHUB_BASE_REF (Actions) или HELP_BASE (локально,
//    например HELP_BASE=origin/test). Без базы шаг пропускается. --no-diff — пропустить шаг явно.
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { KNOWN_FLAGS, helpArticleTitle, readHelpArticles, readHelpChanges, root } from "./help-articles.mjs";

const errorSet = new Set();
const warnings = [];
const err = (msg) => errorSet.add(msg);

const seo = JSON.parse(await readFile(path.join(root, "src/seo/pages.json"), "utf8"));
const coverage = JSON.parse(await readFile(path.join(root, "src/help/route-exceptions.json"), "utf8"));
const exceptions = coverage.exceptions ?? {};

// --- Маршруты роутера
const routerSource = await readFile(path.join(root, "src/navigation/AppRouter.tsx"), "utf8");
const routerCode = routerSource.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/^\s*\/\/.*$/gm, "");
const routes = [...new Set([...routerCode.matchAll(/<Route\b[^>]*\bpath=["']([^"']+)["']/g)].map((m) => m[1]))];
if (!routes.length) err("AppRouter.tsx: не найдено ни одного <Route path=…> — разбор роутера сломан");

const routeRe = (pattern) => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/:[A-Za-z_]\w*/g, "[^/]+").replace(/\*/g, ".*")}$`);
const routeMatchers = routes.filter((r) => r !== "*").map(routeRe);
const isAppPath = (p) => routeMatchers.some((re) => re.test(p));

// --- Статьи
const articles = await readHelpArticles();
const changes = await readHelpChanges();
const bySlug = new Map(articles.map((a) => [a.slug, a]));
const DATE = /^\d{4}-\d{2}-\d{2}$/;

for (const a of articles) {
  const where = a.file;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(a.slug)) err(`${where}: имя файла — латиница в нижнем регистре и дефисы (это адрес /help/<имя>)`);
  if (!a.hasFrontmatter) { err(`${where}: нет frontmatter (--- … ---) в начале файла`); continue; }
  for (const key of ["title", "description", "order", "route", "flag", "updated"]) {
    if (!(key in a.data)) err(`${where}: во frontmatter нет поля ${key}${key === "route" || key === "flag" ? " (может быть пустым)" : ""}`);
  }
  if (!a.title) err(`${where}: пустой title`);
  if (!a.description) err(`${where}: пустой description`);
  if (a.description.length > 160) err(`${where}: description длиннее 160 символов (${a.description.length}) — его показывает поиск`);
  const tabTitle = helpArticleTitle(a, seo.brand);
  if (tabTitle.length > 60) err(`${where}: заголовок вкладки «${tabTitle}» длиннее 60 символов (${tabTitle.length}) — сократите title`);
  if (!Number.isFinite(a.order)) err(`${where}: order — число`);
  if (a.updated && !DATE.test(a.updated)) err(`${where}: updated — дата YYYY-MM-DD`);
  if (a.flag && !KNOWN_FLAGS.includes(a.flag)) err(`${where}: неизвестный flag «${a.flag}», допустимы: ${KNOWN_FLAGS.join(", ")} или пусто`);
  if (/^#\s/m.test(a.body)) err(`${where}: заголовок # в тексте — заголовок статьи берётся из title, в тексте начинайте с ##`);
  for (const r of a.routes) {
    if (!routes.includes(r)) err(`${where}: route «${r}» нет в AppRouter.tsx — маршрут переименован или удалён?`);
  }
}

// --- Покрытие маршрутов
const covered = new Map();
for (const a of articles) for (const r of a.routes) covered.set(r, [...(covered.get(r) ?? []), a.slug]);
for (const r of routes) {
  if (covered.has(r) || r in exceptions) continue;
  err(`Маршрут ${r} не описан: добавьте его в поле route статьи src/help/content/*.md или в исключения src/help/route-exceptions.json (с причиной)`);
}
for (const r of Object.keys(exceptions)) {
  if (!routes.includes(r)) err(`src/help/route-exceptions.json: исключение «${r}» — такого маршрута больше нет, уберите его`);
  if (covered.has(r)) err(`src/help/route-exceptions.json: «${r}» описан в статье ${covered.get(r).join(", ")} — исключение не нужно`);
}

// --- Ссылки в статьях, для каждого набора флагов
const flagSets = [[], ...KNOWN_FLAGS.map((f) => [f]), KNOWN_FLAGS];
const LINK = /\[[^\]]+\]\(([^)\s]+)\)/g;
function checkHelpLink(from, href, visible, label) {
  const [p, anchor] = href.split("#");
  const slug = p.replace(/^\/help\/?/, "");
  if (!slug) return;
  const target = bySlug.get(slug);
  if (!target) return err(`${from}: ссылка ${href} — статьи «${slug}» нет`);
  if (!visible.has(slug)) return err(`${from}: ссылка ${href} ведёт на статью с флагом ${target.flag}, а сама видна без него (${label}) — уберите ссылку или поставьте тот же flag`);
  if (anchor && !target.anchors.includes(anchor)) err(`${from}: ссылка ${href} — в статье «${slug}» нет раздела #${anchor}. Есть: ${target.anchors.join(", ")}`);
}
for (const set of flagSets) {
  const visible = new Set(articles.filter((a) => !a.flag || set.includes(a.flag)).map((a) => a.slug));
  const label = set.length ? `флаги ${set.join("+")}` : "без флагов";
  for (const a of articles.filter((x) => visible.has(x.slug))) {
    for (const [, href] of a.body.matchAll(LINK)) {
      if (/^(https?:|mailto:)/.test(href)) continue;
      if (href.startsWith("#")) {
        if (!a.anchors.includes(href.slice(1))) err(`${a.file}: ссылка ${href} — в статье нет такого раздела`);
      } else if (href === "/help" || href.startsWith("/help/")) {
        checkHelpLink(a.file, href, visible, label);
      } else if (href.startsWith("/")) {
        const p = href.split(/[?#]/)[0];
        if (!isAppPath(p)) err(`${a.file}: ссылка ${href} — такой страницы нет в AppRouter.tsx`);
      } else {
        err(`${a.file}: ссылка ${href} — пишите адрес от корня (/…) или полный https://`);
      }
    }
  }
}

// --- «Что нового»
for (const c of changes) {
  if (!c.hasFrontmatter) { err(`${c.file}: нет frontmatter`); continue; }
  if (!DATE.test(c.data.date ?? "")) err(`${c.file}: date — дата YYYY-MM-DD`);
  if (!c.data.title) err(`${c.file}: пустой title`);
  const [slug, anchor] = (c.data.article ?? "").split("#");
  const target = bySlug.get(slug);
  if (!target) err(`${c.file}: article «${c.data.article ?? ""}» — нет такой статьи (имя файла из src/help/content без .md)`);
  else if (anchor && !target.anchors.includes(anchor)) err(`${c.file}: в статье «${slug}» нет раздела #${anchor}. Есть: ${target.anchors.join(", ")}`);
}

// --- PR: страницы или маршруты изменились без правки инструкции
const skipDiff = process.argv.includes("--no-diff");
const base = process.env.HELP_BASE || (process.env.GITHUB_BASE_REF ? `origin/${process.env.GITHUB_BASE_REF}` : "");
if (skipDiff) {
  console.log("[help:check] проверка PR пропущена (--no-diff)");
} else if (!base) {
  console.log("[help:check] проверка PR пропущена: нет GITHUB_BASE_REF / HELP_BASE");
} else {
  let changed = [];
  try {
    changed = execFileSync("git", ["diff", "--name-only", `${base}...HEAD`], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
  } catch (e) {
    err(`git diff ${base}...HEAD не выполнился (${e.message.split("\n")[0]}). В CI нужен actions/checkout с fetch-depth: 0`);
  }
  const ui = changed.filter((f) => f.startsWith("src/pages/") || f === "src/navigation/AppRouter.tsx");
  const docs = changed.filter((f) => f.startsWith("src/help/"));
  let labels = [];
  if (process.env.GITHUB_EVENT_PATH) {
    try {
      const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, "utf8"));
      labels = (event.pull_request?.labels ?? []).map((l) => l.name);
    } catch { /* событие не PR */ }
  }
  if (process.env.HELP_LABELS) labels.push(...process.env.HELP_LABELS.split(","));
  console.log(`[help:check] PR против ${base}: файлов ${changed.length}, страниц/маршрутов ${ui.length}, инструкции ${docs.length}`);
  if (ui.length && !docs.length) {
    if (labels.includes("no-docs")) {
      console.log("[help:check] метка no-docs: изменения страниц без правки инструкции разрешены");
    } else {
      err(`PR меняет страницы или маршруты, но не трогает src/help/**:\n    ${ui.join("\n    ")}\n  Обновите статью (и поле updated) или запись в src/help/changelog. Если пользователю ничего не видно — метка no-docs на PR.`);
    }
  }
}

const errors = [...errorSet];
for (const w of warnings) console.warn(`[help:check] предупреждение: ${w}`);
if (errors.length) {
  for (const e of errors) console.error(`[help:check] ОШИБКА: ${e}`);
  console.error(`[help:check] ошибок: ${errors.length}`);
  process.exit(1);
}
console.log(`[help:check] ok: статей ${articles.length}, записей «Что нового» ${changes.length}, маршрутов ${routes.length} (исключений ${Object.keys(exceptions).length})`);
