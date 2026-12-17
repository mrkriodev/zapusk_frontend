/**
 * Восстановление после деплоя (S7, smoke d48): у открытой вкладки старый index.html ссылается на чанки,
 * которых на сервере уже нет (404 на /assets/DualCompare-*.js и т. п.). Vite в этом случае шлёт событие
 * vite:preloadError, а import() отклоняется. Перезагружаем страницу один раз, чтобы браузер взял свежий
 * index.html и новые чанки. Повторить import() без перезагрузки бесполезно: Chrome, Firefox и Safari
 * запоминают неудачный модуль (см. spravochnik/translations.ts).
 *
 * Защита от цикла: время последней такой перезагрузки храним в sessionStorage. Если чанк не грузится и
 * после перезагрузки (меньше RETRY_WINDOW_MS назад) или sessionStorage недоступен, второй раз не
 * перезагружаем — показываем плашку «Вышло обновление, обновите страницу» с кнопкой.
 *
 * Событие vite:preloadError не отменяем (preventDefault): иначе import() разрешается в undefined и
 * React.lazy падает с «Cannot read properties of undefined (reading 'default')». Ошибка идёт дальше,
 * её ловят lazyChunk/guardChunk (компонент остаётся в Suspense-fallback, пока идёт перезагрузка или
 * висит плашка) и обработчик unhandledrejection (прочие import()).
 */
const KEY = "zapusk.preloadReloadAt";
const RETRY_WINDOW_MS = 60_000;
export const UPDATE_BANNER_ID = "zapusk-update-banner";

type State = "idle" | "reloading" | "banner";
let state: State = "idle";
const seen = new WeakSet<object>();

const CHUNK_ERROR = [
  /Failed to fetch dynamically imported module/i, // Chrome
  /error loading dynamically imported module/i, // Firefox
  /Importing a module script failed/i, // Safari
  /Unable to preload CSS/i, // Vite: CSS чанка
  /is not a valid JavaScript MIME type/i, // вместо чанка пришёл index.html
];

/** Ошибка загрузки чанка (а не ошибка в коде самого модуля) */
export function isChunkLoadError(error: unknown): boolean {
  if (error && typeof error === "object" && seen.has(error)) return true;
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return CHUNK_ERROR.some((re) => re.test(message));
}

function lastReloadAt(): number {
  try {
    return Number(sessionStorage.getItem(KEY)) || 0;
  } catch {
    return 0;
  }
}

const BANNER_TEXT: Record<string, [string, string]> = {
  ru: ["Вышло обновление, обновите страницу", "Обновить"],
  en: ["An update is available — please refresh the page", "Refresh"],
  zh: ["已发布更新，请刷新页面", "刷新"],
};

function showBanner(win: Window) {
  const doc = win.document;
  if (!doc.body || doc.getElementById(UPDATE_BANNER_ID)) return;
  const lang = (doc.documentElement.lang || "ru").slice(0, 2);
  const [text, action] = BANNER_TEXT[lang] ?? BANNER_TEXT.ru;
  // Обычный DOM, а не React: дерево React к этому моменту может быть сломано
  const banner = doc.createElement("div");
  banner.id = UPDATE_BANNER_ID;
  banner.setAttribute("role", "alert");
  banner.style.cssText = "position:fixed;left:16px;right:16px;bottom:24px;margin:0 auto;width:fit-content;z-index:2147483647;" +
    "display:flex;align-items:center;gap:16px;box-sizing:border-box;padding:12px 16px;" +
    "border:1px solid rgba(255,255,255,.18);border-radius:12px;background:#1f2937;color:#fff;" +
    "font:500 15px/1.4 system-ui,sans-serif;" +
    "box-shadow:0 8px 24px rgba(0,0,0,.25)";
  const label = doc.createElement("span");
  label.textContent = text;
  const button = doc.createElement("button");
  button.type = "button";
  button.textContent = action;
  button.style.cssText = "flex:none;padding:8px 14px;border:0;border-radius:8px;background:#fff;color:#111827;" +
    "font:600 14px/1 system-ui,sans-serif;cursor:pointer";
  button.addEventListener("click", () => win.location.reload());
  banner.append(label, button);
  doc.body.append(banner);
}

/**
 * Чанк не загрузился: одна перезагрузка, а если она уже была недавно — плашка.
 * Повторные вызовы (несколько чанков сразу) ничего не добавляют.
 */
export function recoverFromChunkError(error?: unknown, win: Window = window): void {
  if (error && typeof error === "object") seen.add(error);
  if (state !== "idle") return;
  if (Date.now() - lastReloadAt() < RETRY_WINDOW_MS) {
    state = "banner";
    showBanner(win);
    return;
  }
  try {
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    // без sessionStorage защиты от цикла нет — не перезагружаем, а просим обновить вручную
    state = "banner";
    showBanner(win);
    return;
  }
  state = "reloading";
  win.location.reload();
}

/**
 * Обёртка import(): при ошибке загрузки чанка запускает восстановление и не завершается
 * (вызвавший код ждёт перезагрузки или остаётся под плашкой). Другие ошибки — как раньше.
 */
export function guardChunk<T>(promise: Promise<T>): Promise<T> {
  return promise.catch((error: unknown) => {
    if (!isChunkLoadError(error)) throw error;
    recoverFromChunkError(error);
    return new Promise<T>(() => {});
  });
}

export function installPreloadRecovery(win: Window = window) {
  win.addEventListener("vite:preloadError", (event) => {
    recoverFromChunkError((event as Event & { payload?: unknown }).payload, win);
  });
  // import() вне lazyChunk/guardChunk: ошибка чанка не должна стать необработанной ошибкой страницы
  win.addEventListener("unhandledrejection", (event) => {
    if (!isChunkLoadError(event.reason)) return;
    event.preventDefault();
    recoverFromChunkError(event.reason, win);
  });
}
