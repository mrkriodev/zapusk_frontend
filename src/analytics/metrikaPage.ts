/** Что Метрика видит как адрес и заголовок страницы.
 *  Публичные разделы (лендинг, Моделплейс, Фабрика, тарифы, документы, справка, справочник) — как есть.
 *  Остальные разделы — личные: вместо адреса шаблон маршрута без id и токенов, вместо document.title — название
 *  раздела. tag.js сам читает document.title и location при init и reachGoal, поэтому на время этих вызовов
 *  заголовок и адрес подменяются (withSafePage). */
import { stripHandoff } from "../exportPackage/handoffUrl";

const BRAND = "ЗАПУСК";

/** Метки рекламы и язык — единственное, что остаётся в query личных разделов */
const KEEP_PARAMS = /^(utm_[a-z_]+|yclid|lang)$/;

const PUBLIC: RegExp[] = [
  /^\/$/,
  /^\/modelplace(\/[^/]+)?$/,
  /^\/factory(\/join|\/vendor)?$/,
  /^\/pricing$/,
  /^\/about$/,
  /^\/legal(\/[^/]+)?$/,
  /^\/open-source$/,
  /^\/help(\/[^/]+)?$/,
  /^\/spravochnik(\/[^/]+){0,2}$/,
];

/** Личные разделы: шаблон адреса и название. Порядок важен — первое совпадение */
const PRIVATE: Array<[RegExp, string, string]> = [
  [/^\/(lab|creating)$/, "/lab", "Лаборатория"],
  [/^\/(knowledge|statistics)$/, "/knowledge", "Ядро знаний"],
  [/^\/(profile|studio)$/, "/profile", "Профиль"],
  [/^\/projects$/, "/projects", "Проекты"],
  [/^\/projects\/new$/, "/projects/new", "Новый проект"],
  [/^\/projects\/[^/]+\/tasks\/[^/]+$/, "/projects/:id/tasks/:id", "Проект"],
  [/^\/projects\/[^/]+\/assemblies\/[^/]+$/, "/projects/:id/assemblies/:id", "Проект"],
  [/^\/projects\/[^/]+(\/.*)?$/, "/projects/:id", "Проект"],
  [/^\/(invite\/project|project-invites)\/[^/]+$/, "/invite/project/:id", "Приглашение в проект"],
  [/^\/factory\/vendor\/invite$/, "/factory/vendor/invite", "Приглашение производителя"],
  [/^\/billing\/pay\/[^/]+$/, "/billing/pay/:id", "Оплата"],
  [/^\/billing\/cancel$/, "/billing/cancel", "Оплата"],
  [/^\/account\/(purchases|activity|orders|knowledge|files|plan|team|settings|ideas|notifications)$/, "", "Личный кабинет"],
  [/^\/account(\/.*)?$/, "/account", "Личный кабинет"],
];

export type SafePage = {
  /** Адрес для Метрики */
  url: string;
  /** Заголовок для Метрики; null — публичная страница, остаётся document.title */
  title: string | null;
};

/** Адрес и заголовок страницы для Метрики */
export function safePage(href: string): SafePage {
  const u = new URL(stripHandoff(href), location.href);
  const path = u.pathname.replace(/\/+$/, "") || "/";
  if (PUBLIC.some((re) => re.test(path))) {
    // На «/» старые ссылки Лаборатории несут id объекта (?conversation=…): параметры Лаборатории не передаются
    if (path === "/") ["conversation", "version"].forEach((k) => u.searchParams.delete(k));
    return { url: u.href, title: null };
  }
  const hit = PRIVATE.find(([re]) => re.test(path));
  const tpl = hit ? hit[1] || path : "/:page";
  const name = hit ? hit[2] : "Страница";
  const q = new URLSearchParams();
  u.searchParams.forEach((v, k) => { if (KEEP_PARAMS.test(k)) q.append(k, v); });
  const qs = q.toString();
  return { url: `${u.origin}${tpl}${qs ? `?${qs}` : ""}`, title: `${name} | ${BRAND}` };
}

/** Реферер для Метрики: свой домен — как адрес страницы, чужой — как есть */
export function safeReferrer(ref: string): string {
  if (!ref) return ref;
  try {
    return new URL(ref).origin === location.origin ? safePage(ref).url : ref;
  } catch {
    return "";
  }
}

/** Подмена заголовка и адреса: swapPage → restore. null — адрес подменить не удалось (WebKit ограничивает
 *  частоту replaceState), заголовок тогда тоже не трогаем */
type Restore = () => void;

function swapPage(title: string, url: string): Restore | null {
  const realTitle = document.title;
  const realHref = location.href;
  const state: unknown = history.state;
  if (realHref !== url) {
    try {
      history.replaceState(state, "", url);
    } catch {
      return null;
    }
  }
  document.title = title;
  return () => {
    // Заголовок и адрес возвращаются, только если их за это время никто не сменил: обработчик мог перейти на другой маршрут
    if (document.title === title) document.title = realTitle;
    if (realHref === url || location.href !== url) return;
    try {
      history.replaceState(state, "", realHref);
    } catch {
      // Одна повторная попытка: если пользователь никуда не перешёл — прежние адрес и history.state
      window.setTimeout(() => {
        if (location.href !== url) return;
        try {
          history.replaceState(state, "", realHref);
        } catch {
          /* адрес остаётся шаблоном до следующего перехода */
        }
      }, 300);
    }
  };
}

/** Вызов tag.js с подменённым на время вызова заголовком и адресом (tag.js читает их синхронно).
 *  pageHref — страница, от имени которой вызов (init после загрузки tag.js — первая страница визита).
 *  Если и она, и текущая страница публичные — без подмены. Адрес не подменился — вызова нет, false */
export function withSafePage(fn: () => void, pageHref: string = location.href): boolean {
  const page = safePage(pageHref);
  const current = safePage(location.href);
  if (page.title === null && current.title === null) {
    fn();
    return true;
  }
  const restore = swapPage(page.title ?? current.title ?? document.title, page.url);
  if (!restore) return false;
  try {
    fn();
  } finally {
    restore();
  }
  return true;
}

/** Автоцель «Отправка формы» (настройка счётчика): tag.js шлёт её из своего обработчика submit на window в фазе
 *  перехвата и берёт document.title и адрес (page-ref). Наш обработчик на window зарегистрирован раньше — подменяет,
 *  обработчик на document (та же фаза, сразу после window) возвращает. Подмена снята до обработчиков React
 *  (navigate в onSubmit идёт с настоящего адреса) и до обычной отправки формы (action без атрибута — настоящий адрес). */
let submitRestore: Restore | null = null;

function restoreAfterSubmit() {
  const r = submitRestore;
  submitRestore = null;
  r?.();
}

/** Второй путь той же автоцели: клик по кнопке отправки, после которого submit не наступил (поле не прошло проверку
 *  браузера, onClick отменил отправку). tag.js тогда шлёт цель своим таймером через 300 мс. Наш таймер на 290 мс
 *  (зарегистрирован раньше) подменяет заголовок и адрес на 60 мс вокруг него; был submit — таймер снимается. */
const CLICK_GOAL_MS = 290;
const CLICK_GOAL_HOLD_MS = 60;
let clickTimer = 0;

export function installSubmitGuard() {
  window.addEventListener("click", (e) => {
    const el = e.target instanceof Element ? e.target.closest("button, input") : null;
    if (!(el instanceof HTMLButtonElement || el instanceof HTMLInputElement) || el.type !== "submit" || !el.form) return;
    window.clearTimeout(clickTimer);
    clickTimer = window.setTimeout(() => {
      const page = safePage(location.href);
      if (page.title === null) return;
      const restore = swapPage(page.title, page.url);
      if (restore) window.setTimeout(restore, CLICK_GOAL_HOLD_MS);
    }, CLICK_GOAL_MS);
  }, true);
  window.addEventListener("submit", () => {
    window.clearTimeout(clickTimer);
    restoreAfterSubmit();
    const page = safePage(location.href);
    if (page.title === null) return;
    submitRestore = swapPage(page.title, page.url);
    // Страховка: событие остановили до document — вернуть следующей задачей
    if (submitRestore) window.setTimeout(restoreAfterSubmit, 0);
  }, true);
  document.addEventListener("submit", restoreAfterSubmit, true);
}

/** Личная страница: адрес и заголовок для Метрики обобщаются, содержимое закрыто от записи (HIDE_CLASS) */
export const isPrivatePage = (pathname: string): boolean => safePage(pathname).title !== null;

/** Класс Метрики: элемент и всё внутри не записываются (Вебвизор) */
export const HIDE_CLASS = "ym-hide-content";

/** Модалки и всплывающие списки через createPortal ложатся прямо в <body>, вне #root: закрыты всегда,
 *  на публичных страницах тоже — в них личные данные (имя, файлы, параметры объекта) */
export function installPortalGuard() {
  const mark = (n: Node) => {
    if (n instanceof HTMLElement && n.id !== "root" && !(n instanceof HTMLScriptElement) && !n.classList.contains(HIDE_CLASS)) n.classList.add(HIDE_CLASS);
  };
  document.body.childNodes.forEach(mark);
  if (typeof MutationObserver === "undefined") return;
  new MutationObserver((records) => {
    for (const r of records) {
      // React при смене className стирает чужие классы — возвращаем
      if (r.type === "attributes") { if (r.target.parentNode === document.body) mark(r.target); }
      else if (r.target === document.body) r.addedNodes.forEach(mark);
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
}
