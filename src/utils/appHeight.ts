/** Высота каркаса приложения (--app-h): видимая область окна в px.
 *
 *  100dvh на планшетах ненадёжен (15.12, Игорь: Яндекс Браузер на планшете, альбомная, 1424×808 — низ боковой панели
 *  с аватаром обрезан): браузер может считать dvh от полной высоты, пока адресная строка видна. innerHeight
 *  и visualViewport показывают то, что видно на самом деле, — берём меньшее (visualViewport × scale, чтобы не реагировать
 *  на масштаб жестом). Пока фокус в поле ввода, visualViewport сжимается экранной клавиатурой — тогда только innerHeight,
 *  как раньше с dvh. Значение — в отдельной таблице стилей (adoptedStyleSheets), не в атрибуте style: так оно не попадает
 *  в HTML пререндера и не требует 'unsafe-inline' в CSP. Без JS и без поддержки — запасные значения в index.css (.h-app). */
const editing = () => {
  const a = document.activeElement as HTMLElement | null;
  return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable);
};

export function visibleHeight(): number {
  const inner = window.innerHeight;
  const vv = window.visualViewport;
  if (!vv || editing()) return inner;
  return Math.min(inner, Math.round(vv.height * vv.scale));
}

export function installAppHeight() {
  if (typeof window === "undefined" || typeof CSSStyleSheet === "undefined" || !("adoptedStyleSheets" in document)) return;
  let sheet: CSSStyleSheet;
  try {
    sheet = new CSSStyleSheet();
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  } catch {
    return;
  }
  let last = 0;
  const update = () => {
    const h = visibleHeight();
    if (h <= 0 || h === last) return;
    last = h;
    sheet.replaceSync(`:root{--app-h:${h}px}`);
  };
  update();
  window.addEventListener("resize", update);
  window.addEventListener("orientationchange", update);
  window.visualViewport?.addEventListener("resize", update);
  // Клавиатура закрылась — фокус ушёл из поля
  document.addEventListener("focusout", () => window.setTimeout(update, 100));
}
