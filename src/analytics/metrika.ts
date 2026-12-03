/** Яндекс Метрика (SEO этап 1, п. 5).
 *  Номер счётчика — VITE_YM_ID при сборке. Пусто — счётчик не грузится, reachGoal/hit ничего не делают.
 *  Скрипт подключается из модуля, без inline-кода: работает при CSP script-src 'self' https://mc.yandex.ru.
 *  При пререндере (scripts/prerender.mjs ставит window.__PRERENDER__) счётчик не грузится, чтобы не попасть в статический HTML. */

export type Goal = "signup_start" | "signup_done" | "generation_start" | "factory_join_click";

type Ym = ((id: number, method: string, ...args: unknown[]) => void) & { a?: unknown[][]; l?: number };

declare global {
  interface Window {
    ym?: Ym;
    __PRERENDER__?: boolean;
  }
}

const ID = Number(import.meta.env.VITE_YM_ID || 0);
let started = false;
let lastUrl = "";

const enabled = () => started && typeof window.ym === "function";

export function initMetrika() {
  if (started || !ID || typeof window === "undefined" || window.__PRERENDER__) return;
  started = true;
  // Очередь вызовов до загрузки tag.js — как в официальном сниппете
  const ym: Ym = (...args: unknown[]) => { (ym.a = ym.a || []).push(args); };
  ym.l = Date.now();
  window.ym = ym;
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://mc.yandex.ru/metrika/tag.js";
  document.head.appendChild(script);
  lastUrl = location.href;
  window.ym(ID, "init", {
    defer: true, // просмотры шлём сами в hitPage: первый — сразу после init, дальше — на смену маршрута
    clickmap: true,
    trackLinks: true,
    accurateTrackBounce: true,
    webvisor: true,
  });
  window.ym(ID, "hit", lastUrl, { title: document.title, referer: document.referrer });
}

/** Просмотр страницы при переходе внутри SPA */
export function hitPage(url: string = location.href) {
  if (!enabled() || url === lastUrl) return;
  const referer = lastUrl;
  lastUrl = url;
  window.ym!(ID, "hit", url, { title: document.title, referer });
}

/** Цель Метрики. Цели с такими же идентификаторами нужно завести в интерфейсе счётчика (тип «JavaScript-событие»). */
export function reachGoal(goal: Goal, params?: Record<string, unknown>) {
  if (!enabled()) return;
  window.ym!(ID, "reachGoal", goal, params);
}
