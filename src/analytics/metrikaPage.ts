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

/** Вызов tag.js с подменённым на время вызова заголовком и адресом (tag.js читает их синхронно).
 *  pageHref — страница, от имени которой вызов (init после загрузки tag.js — первая страница визита).
 *  Если и она, и текущая страница публичные — без подмены. */
export function withSafePage(fn: () => void, pageHref: string = location.href) {
  const page = safePage(pageHref);
  const current = safePage(location.href);
  if (page.title === null && current.title === null) return fn();
  const title = document.title;
  const href = location.href;
  const state: unknown = history.state;
  document.title = page.title ?? current.title ?? title;
  try {
    history.replaceState(state, "", page.url);
  } catch {
    /* адрес не подменить — заголовок всё равно подменён */
  }
  try {
    fn();
  } finally {
    document.title = title;
    try {
      history.replaceState(state, "", href);
    } catch {
      /* ignore */
    }
  }
}

/** Автоцель «Отправка формы» (настройка счётчика) tag.js отправляет из своего обработчика submit с document.title.
 *  Обработчик на window в фазе перехвата срабатывает раньше: на личной странице заголовок на время события
 *  обобщён и возвращается следующей задачей, если страница его за это время не сменила. Адрес не подменяется:
 *  обработчик формы может сам перейти на другой маршрут. */
export function installSubmitGuard() {
  window.addEventListener("submit", () => {
    const page = safePage(location.href);
    if (page.title === null) return;
    const title = document.title;
    document.title = page.title;
    window.setTimeout(() => {
      if (document.title === page.title) document.title = title;
    }, 0);
  }, true);
}
