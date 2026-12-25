/** Яндекс Метрика.
 *  Номер счётчика — VITE_YM_ID при сборке. Пусто — счётчик не грузится вообще, reachGoal/hitPage ничего не делают, баннер cookie не показывается.
 *  Счётчик грузится только после согласия «Принять» (consent.ts) и не грузится для ботов (utils/isBot.ts)
 *  и при пререндере (scripts/prerender.mjs ставит window.__PRERENDER__), чтобы не попасть в статический HTML.
 *  Скрипт подключается из модуля, без inline-кода: работает при CSP script-src 'self' https://mc.yandex.ru …
 *  (шаблон политики — docs/nginx/csp-yandex-metrica.conf). */
import { stripHandoff } from "../exportPackage/handoffUrl";
import { isBot } from "../utils/isBot";
import { installPortalGuard, installSubmitGuard, safePage, safeReferrer, withSafePage } from "./metrikaPage";
import { closeCookieSettings, getConsent, setConsent, subscribeConsent, type Consent } from "./consent";

/** Цели. С такими же идентификаторами их нужно завести в интерфейсе счётчика (тип «JavaScript-событие»). */
export type Goal = "signup_start" | "signup_done" | "login_done" | "generation_start" | "factory_join_click" | "factory_order_start";

type Ym = ((id: number, method: string, ...args: unknown[]) => void) & { a?: unknown[][]; l?: number };

declare global {
  interface Window {
    ym?: Ym;
    __PRERENDER__?: boolean;
  }
}

export const TAG_URL = "https://mc.yandex.ru/metrika/tag.js";
const ID = Number(import.meta.env.VITE_YM_ID || 0);

let started = false;
/** tag.js загружен и init вызван: до этого вызовы копятся в pending */
let ready = false;
let pending: Array<() => void> = [];
/** tag.js не загрузился (блокировщик, сеть): вызовы больше не копятся */
let failed = false;
/** Предел очереди до загрузки tag.js: дальше вызовы отбрасываются */
const PENDING_MAX = 50;
let lastUrl = "";
/** Визит дольше 15 с — не отказ (как accurateTrackBounce: true) */
const NOT_BOUNCE_MS = 15000;
/** P5: документ открыт по внешней ссылке /p/{token} — счётчик в нём не запускаем совсем (и после перехода внутри SPA) */
let blocked = false;

/** P5: страница проекта по внешней ссылке. Токен в адресе даёт доступ к проекту: ни адрес, ни содержимое
 * (Вебвизор) в Метрику не попадают */
export const isPrivateLinkPath = (pathname: string) => /^\/p(\/|$)/.test(pathname);

/** Счётчик вообще может работать в этой сборке и в этом браузере (без учёта согласия) */
export function metrikaAvailable(): boolean {
  if (!Number.isInteger(ID) || ID <= 0 || typeof window === "undefined") return false;
  if (window.__PRERENDER__) return false;
  return !isBot();
}

const enabled = () => started && typeof window.ym === "function";

function initMetrika() {
  if (started || blocked || isPrivateLinkPath(location.pathname) || !metrikaAvailable() || getConsent() !== "all") return;
  started = true;
  installFieldGuard();
  installSubmitGuard();
  installPortalGuard();
  // ecommerce: "dataLayer" — как в официальном коде счётчика
  const w = window as Window & { dataLayer?: unknown[] };
  w.dataLayer = w.dataLayer || [];
  // Очередь вызовов до загрузки tag.js — как в официальном сниппете
  if (typeof window.ym !== "function") {
    const ym: Ym = (...args: unknown[]) => { (ym.a = ym.a || []).push(args); };
    ym.l = Date.now();
    window.ym = ym;
  }
  // C6: токен handoff из фрагмента в Метрику не попадает (main.tsx убирает его из адреса раньше; здесь — страховка)
  lastUrl = stripHandoff(location.href);
  dropLinkStorage();
  // Счётчик считает только просмотры и цели: Вебвизор, карта кликов и учёт ссылок выключены. Первый просмотр init отправляет сам (url, referrer),
  // дальше просмотры шлёт MetrikaRouteTracker при смене маршрута react-router.
  // init — только после загрузки tag.js: из очереди ym.a tag.js забирает вызов позже и читает настоящий document.title и адрес,
  // а после загрузки вызов выполняется сразу, внутри подмены заголовка и адреса (withSafePage).
  const firstUrl = lastUrl;
  const init = () => {
    if (ready) return;
    ready = true;
    safeCall(() => window.ym!(ID, "init", {
      ssr: true,
      webvisor: false,
      clickmap: false,
      ecommerce: "dataLayer",
      referrer: safeReferrer(document.referrer),
      url: safePage(firstUrl).url,
      // Свой таймер tag.js шлёт «не отказ» с настоящим адресом страницы: тот же учёт через 15 с — вызовом notBounce с подменой
      accurateTrackBounce: false,
      trackLinks: false,
    }), firstUrl);
    window.setTimeout(() => call(() => window.ym!(ID, "notBounce")), NOT_BOUNCE_MS);
    const queued = pending;
    pending = [];
    queued.forEach((fn) => safeCall(fn));
  };
  const fail = () => {
    failed = true;
    pending = [];
  };
  // Тег — один на страницу: повторный вызов и уже вставленный tag.js не дублируются
  const existing = document.querySelector<HTMLScriptElement>(`script[src^="${TAG_URL}"]`);
  if (existing && (window as Window & { Ya?: { Metrika2?: unknown } }).Ya?.Metrika2) {
    init();
  } else if (existing) {
    existing.addEventListener("load", init, { once: true });
    existing.addEventListener("error", fail, { once: true });
  } else {
    const script = document.createElement("script");
    script.async = true;
    script.src = `${TAG_URL}?id=${ID}`;
    script.addEventListener("load", init, { once: true });
    script.addEventListener("error", fail, { once: true });
    document.head.appendChild(script);
  }
}

/** Вызов счётчика: после загрузки tag.js — сразу с подменой заголовка и адреса, до неё — после init */
function call(fn: () => void) {
  if (ready) safeCall(fn);
  else if (!failed && pending.length < PENDING_MAX) pending.push(fn);
}

/** Вызов с подменой; ошибка счётчика не ломает приложение и следующие вызовы. Адрес не подменился (частота
 *  replaceState) — одна повторная попытка, иначе вызов отбрасывается: без подмены он ушёл бы с настоящим адресом */
function safeCall(fn: () => void, pageHref?: string) {
  const attempt = () => {
    try {
      return withSafePage(fn, pageHref);
    } catch {
      return true;
    }
  };
  if (!attempt()) window.setTimeout(attempt, 300);
}

/** Учёт ссылок выключен: оставшийся от него ключ _ym…_il больше не нужен */
function dropLinkStorage() {
  try {
    Object.keys(localStorage).filter((k) => /^_ym.*_il$/.test(k)).forEach((k) => localStorage.removeItem(k));
  } catch {
    /* localStorage недоступен */
  }
}

/** Вызывается один раз при старте приложения: грузит счётчик сразу, если согласие уже дано, иначе — в момент «Принять» */
export function startMetrika() {
  if (!metrikaAvailable()) return;
  if (isPrivateLinkPath(location.pathname)) {
    blocked = true;
    return;
  }
  initMetrika();
  if (!started) subscribeConsent(initMetrika);
}

/** Просмотр страницы при переходе внутри SPA */
export function hitPage(rawUrl: string = location.href) {
  const url = stripHandoff(rawUrl);
  // P5: /p/{token} — ни hit, ни url (уже загруженный счётчик выгружает перезагрузка, см. leavePrivateLinkWithMetrika)
  if (isPrivateLinkPath(new URL(url, location.href).pathname)) return;
  if (!enabled() || url === lastUrl) return;
  const referer = safePage(lastUrl).url;
  lastUrl = url;
  const page = safePage(url);
  const title = page.title ?? document.title;
  call(() => window.ym!(ID, "hit", page.url, { title, referer }));
}

/** Счётчик уже загружен в этом документе (tag.js и Вебвизор работают) */
export const metrikaRunning = () => started;

/** P5: переход внутри SPA на /p/{token}, когда счётчик уже загружен (например, «Назад» в истории). tag.js и Вебвизор
 * не выгрузить и не поставить на паузу, поэтому документ перезагружается: при загрузке с /p/ счётчик не стартует.
 * Пока идёт перезагрузка, страница проекта ничего не показывает (PublicProjectPage) */
export function leavePrivateLinkWithMetrika(pathname: string): boolean {
  if (!started || !isPrivateLinkPath(pathname)) return false;
  location.reload();
  return true;
}

/** Цель Метрики. Без согласия или без счётчика — ничего не делает. */
export function reachGoal(goal: Goal, params?: Record<string, unknown>) {
  if (!enabled()) return;
  call(() => window.ym!(ID, "reachGoal", goal, params));
}

/** Цель, которая засчитывается не чаще раза за визит (вкладку): например, первый запрос в Лаборатории */
export function reachGoalOnce(goal: Goal, params?: Record<string, unknown>) {
  if (!enabled()) return;
  const key = `zapusk.ymGoal.${goal}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    /* sessionStorage недоступен — засчитываем */
  }
  reachGoal(goal, params);
}

// Вебвизор не записывает содержимое полей ввода (п. 3.3 Политики ПДн): каждый input, textarea, select и [contenteditable]
// на любой странице получает класс ym-disable-keys — Вебвизор заменяет их содержимое звёздочками.
// Поля появляются позже (модалки, чат, ленивые страницы), а React при смене className стирает чужие классы,
// поэтому MutationObserver следит и за добавлением узлов, и за атрибутами class/contenteditable.
// Вторая линия защиты — опция счётчика «Записывать все поля» выключена (Настройки → Вебвизор в интерфейсе Метрики).
export const NO_RECORD_CLASS = "ym-disable-keys";
const FIELDS = "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

function markField(el: Element) {
  if (el.matches(FIELDS) && !el.classList.contains(NO_RECORD_CLASS)) el.classList.add(NO_RECORD_CLASS);
}

function markTree(root: Element | Document) {
  if (root instanceof Element) markField(root);
  root.querySelectorAll(FIELDS).forEach(markField);
}

function installFieldGuard() {
  markTree(document);
  if (typeof MutationObserver === "undefined") return;
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === "attributes") {
        if (r.target instanceof Element) markField(r.target);
      } else {
        r.addedNodes.forEach((n) => { if (n instanceof Element) markTree(n); });
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "contenteditable"] });
}

/** Отзыв согласия: убрать cookie и данные Метрики (_ym*) и перезагрузить страницу — уже загруженный tag.js иначе не выгрузить */
export function withdrawMetrika() {
  const host = location.hostname;
  const domains = ["", host, `.${host}`, `.${host.split(".").slice(-2).join(".")}`];
  document.cookie.split(";").map((c) => c.split("=")[0].trim()).filter((n) => n.startsWith("_ym")).forEach((name) => {
    domains.forEach((d) => { document.cookie = `${name}=; Max-Age=0; path=/${d ? `; domain=${d}` : ""}`; });
  });
  try {
    Object.keys(localStorage).filter((k) => k.startsWith("_ym")).forEach((k) => localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
  if (started) location.reload();
}

/** Выбор в баннере или в Настройках: сохранить, закрыть баннер; «Только необходимые» после «Принять» — отзыв согласия */
export function chooseConsent(value: Consent) {
  const before = getConsent();
  setConsent(value);
  closeCookieSettings();
  if (value === "necessary" && before !== "necessary") withdrawMetrika();
}
