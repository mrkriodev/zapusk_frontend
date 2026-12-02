/**
 * Восстановление после деплоя (S7): у открытой вкладки старый index.html ссылается на чанки,
 * которых на сервере уже нет. Vite в этом случае шлёт событие vite:preloadError —
 * перезагружаем страницу один раз, чтобы браузер взял свежий index.html и новые чанки.
 *
 * Защита от цикла: время последней такой перезагрузки храним в sessionStorage.
 * Если чанк не грузится и после перезагрузки (меньше RETRY_WINDOW_MS назад), второй раз
 * не перезагружаем — ошибка уходит дальше как обычно.
 */
const KEY = "zapusk.preloadReloadAt";
const RETRY_WINDOW_MS = 60_000;

function lastReloadAt(): number {
  try {
    return Number(sessionStorage.getItem(KEY)) || 0;
  } catch {
    return 0;
  }
}

export function installPreloadRecovery(win: Window = window) {
  win.addEventListener("vite:preloadError", (event) => {
    if (Date.now() - lastReloadAt() < RETRY_WINDOW_MS) return;
    try {
      sessionStorage.setItem(KEY, String(Date.now()));
    } catch {
      // без sessionStorage защиты от цикла нет — не перезагружаем
      return;
    }
    event.preventDefault();
    win.location.reload();
  });
}
