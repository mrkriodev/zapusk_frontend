import { forwardRef, lazy, Suspense, useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type SelectHTMLAttributes } from "react";
import { ChevronDown } from "lucide-react";
import type { PopupStart } from "./SelectPopup";

/**
 * Чанк списка не загрузился (обычно старая вкладка после деплоя): дальше все поля — обычные системные select,
 * без подавления мыши и клавиш. Чанк не критичен, поэтому общее восстановление (preloadRecovery: перезагрузка,
 * плашка «Вышло обновление», preloadReloadAt) для него не запускается — введённое в формы не пропадает.
 * Ошибка ловится здесь и при предзагрузке (наведение), и при открытии; vite:preloadError этого чанка
 * останавливается до общего обработчика, остальных чанков — проходит дальше как раньше.
 */
let popupBroken = false;
const brokenListeners = new Set<() => void>();
const subscribeBroken = (cb: () => void) => { brokenListeners.add(cb); return () => { brokenListeners.delete(cb); }; };
const brokenNow = () => popupBroken;
const markBroken = () => {
  if (popupBroken) return;
  popupBroken = true;
  brokenListeners.forEach((cb) => cb());
};
// Чей чанк не загрузился: по адресу в сообщении (Chrome, Firefox); без адреса (Safari) — свой, если сейчас грузится он
let pending = 0;
// Свой чанк списка: тот же адрес сайта, путь ровно BASE_URL/assets/SelectPopup-<хеш>.js|css (в разработке — исходник).
// Чужой хост, другой путь или «SelectPopup» только в параметрах адреса — не наш: такие ошибки идут общему обработчику.
const BASE_RE = import.meta.env.BASE_URL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const POPUP_ASSET = new RegExp(`^${BASE_RE}assets/SelectPopup-[\\w-]+\\.(?:js|css)$`);
const POPUP_DEV = new RegExp(`^${BASE_RE}src/components/SelectPopup\\.tsx$`);
const isOwnPopupUrl = (raw: string) => {
  let url: URL;
  try {
    url = new URL(raw, window.location.href);
  } catch {
    return false;
  }
  if (url.origin !== window.location.origin) return false;
  if (POPUP_ASSET.test(url.pathname)) return !url.search && !url.hash;
  return import.meta.env.DEV && POPUP_DEV.test(url.pathname); // в разработке Vite дописывает ?t=…
};
const isPopupChunkError = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error ?? "");
  // Адрес — целиком (https://…) или путь от корня (/assets/…), но не «text/html» внутри слова
  const urls = [...message.matchAll(/(?:^|[\s"'(<])((?:https?:\/\/|\/)[^\s"'<>()]+)/g)].map((m) => m[1]);
  if (urls.length) return urls.some(isOwnPopupUrl);
  // Адреса в сообщении нет (браузер не назвал файл) — наш, только если сейчас грузится список
  return pending > 0 && !/\.(m?js|css)\b/.test(message);
};
if (typeof window !== "undefined") {
  // Перехват раньше общего обработчика preloadRecovery (тот же window, фаза перехвата)
  window.addEventListener("vite:preloadError", (event) => {
    if (!isPopupChunkError((event as Event & { payload?: unknown }).payload)) return;
    event.stopImmediatePropagation();
    markBroken();
  }, true);
}

const loadPopup = () => {
  pending += 1;
  const done = () => { pending -= 1; };
  const p = import("./SelectPopup");
  p.then(done, done);
  return p;
};
const prefetchPopup = () => { void loadPopup().catch(markBroken); };

type PopupProps = { select: HTMLSelectElement; start: PopupStart; textClass: string; onClose: () => void };
function BrokenPopup({ select, start, onClose }: PopupProps) {
  useLayoutEffect(() => {
    markBroken();
    onClose();
    // Первое нажатие уже погашено — открываем системный список сразу, если браузер даёт
    if (start.mouse && document.activeElement === select) {
      try { select.showPicker?.(); } catch { /* без активации пользователя — откроется следующим нажатием */ }
    }
  }, [select, start, onClose]);
  return null;
}
const SelectPopup = lazy(() => loadPopup().catch(() => ({ default: BrokenPopup })));

/**
 * Единый выпадающий список сайта (T74). Внутри — нативный <select>: он остаётся полем формы и combobox
 * (id и <label>, aria-*, data-*, ref, autoFocus, required, disabled, optgroup работают как раньше).
 *
 * На компьютере (pointer: fine, нажатие мышью) системный список не открывается — вместо него свой список
 * в стиле сайта (APG Collapsible Dropdown Listbox: фокус переходит в listbox с именем поля, активный вариант —
 * aria-activedescendant, select на это время скрыт из дерева доступности; при закрытии фокус возвращается).
 * На телефоне и при касании пальцем — системный список (мобильные пикеры).
 * Сам список — ленивый чанк SelectPopup (портал, position: fixed: модальные окна, панели и прокрутка его не обрезают;
 * вверх, если внизу мало места). Координаты — style-атрибутом (CSP: style-src-attr 'unsafe-inline').
 *
 * Клавиатура (как APG select-only combobox): ↓ ↑ Enter Space Alt+↓ открывают; ↑ ↓ PageUp PageDown Home End —
 * по вариантам; набор букв — к варианту; Enter, Space, Tab, Alt+↑ — выбрать; Escape — закрыть только список.
 *
 * field   — поле формы, 44 px (как поля входа);
 * compact — поле в плотной форме, 36 px;
 * pill    — переключатель в панели инструментов (сортировка, роль, организация), 36 px;
 * chip    — встроенный в другое поле (раздел в строке вопроса ядра знаний), 32 px.
 */
export type SelectVariant = "field" | "compact" | "pill" | "chip";

const BASE =
  "peer min-w-0 cursor-pointer appearance-none truncate text-ink outline-none transition-[background-color,box-shadow] duration-150 " +
  "focus:ring-2 focus:ring-accent data-[select-open]:ring-2 data-[select-open]:ring-accent disabled:cursor-not-allowed disabled:text-subtle aria-[invalid=true]:ring-danger/70";

const VARIANT: Record<SelectVariant, string> = {
  field: "block h-11 w-full rounded-xl bg-card pl-3.5 pr-10 text-base sm:text-[15px] ring-1 ring-line-strong hover:ring-subtle disabled:bg-panel disabled:hover:ring-line-strong",
  compact: "block h-9 w-full rounded-xl bg-card pl-3 pr-9 text-base sm:text-sm ring-1 ring-line-strong hover:ring-subtle disabled:bg-panel disabled:hover:ring-line-strong",
  pill: "h-9 rounded-full bg-card pl-4 pr-9 text-base sm:text-sm ring-1 ring-line-strong hover:ring-subtle disabled:bg-panel disabled:hover:ring-line-strong",
  chip: "h-8 rounded-full bg-panel pl-3 pr-8 text-[13px] text-ink-2 hover:bg-panel-3",
};

const WRAP: Record<SelectVariant, string> = {
  field: "relative block w-full",
  compact: "relative block w-full",
  pill: "relative inline-flex max-w-full",
  chip: "relative inline-flex max-w-full",
};

const ICON: Record<SelectVariant, string> = {
  field: "right-3.5 h-4 w-4",
  compact: "right-3 h-4 w-4",
  pill: "right-3 h-4 w-4",
  chip: "right-2.5 h-3.5 w-3.5",
};

/** Размер текста вариантов в своём списке — как у поля */
const LIST_TEXT: Record<SelectVariant, string> = { field: "text-[15px]", compact: "text-sm", pill: "text-sm", chip: "text-[13px]" };

type Props = SelectHTMLAttributes<HTMLSelectElement> & {
  variant?: SelectVariant;
  /** Классы обёртки: ширина и раскладка (сам select занимает обёртку целиком) */
  wrapperClassName?: string;
};

const FINE = "(pointer: fine)";
const subscribeFine = (cb: () => void) => {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia(FINE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const fineNow = () => typeof window !== "undefined" && !!window.matchMedia && window.matchMedia(FINE).matches;

/** Клавиши закрытого поля, которые открывают свой список (остальные — как у select) */
const OPEN_KEYS = new Set(["ArrowDown", "ArrowUp", "Enter", " ", "F4"]);

const SelectBox = forwardRef<HTMLSelectElement, Props>(function SelectBox(
  { variant = "field", className = "", wrapperClassName = "", children, onMouseDown, onPointerDown, onPointerEnter, onKeyDown, onBlur, ...props }, ref,
) {
  const fineMedia = useSyncExternalStore(subscribeFine, fineNow, () => false);
  const broken = useSyncExternalStore(subscribeBroken, brokenNow, () => false);
  const fine = fineMedia && !broken;
  const [el, setEl] = useState<HTMLSelectElement | null>(null);
  const pointer = useRef("mouse");
  const [start, setStart] = useState<PopupStart | null>(null);
  const setRef = useCallback((node: HTMLSelectElement | null) => {
    setEl(node);
    if (typeof ref === "function") ref(node);
    else if (ref) ref.current = node;
  }, [ref]);
  const close = useCallback(() => setStart(null), []);
  const open = !!start && fine && !props.disabled;

  const handlePointerDown = (event: PointerEvent<HTMLSelectElement>) => {
    onPointerDown?.(event);
    pointer.current = event.pointerType || "mouse";
  };
  const handlePointerEnter = (event: PointerEvent<HTMLSelectElement>) => {
    onPointerEnter?.(event);
    if (fine && event.pointerType !== "touch") prefetchPopup();
  };
  const handleMouseDown = (event: MouseEvent<HTMLSelectElement>) => {
    onMouseDown?.(event);
    if (event.defaultPrevented || !fine || pointer.current === "touch" || event.button !== 0 || event.currentTarget.disabled) return;
    event.preventDefault(); // системный список не открываем
    if (open) { setStart(null); return; } // закрытие вернёт фокус на поле само (после снятия aria-hidden)
    event.currentTarget.focus();
    setStart({ mouse: true });
  };
  // Фокус ушёл с поля, пока грузится чанк списка, — не открываем (переход фокуса в сам список — не уход)
  const handleBlur = (event: FocusEvent<HTMLSelectElement>) => {
    onBlur?.(event);
    const to = event.relatedTarget as Element | null;
    if (start && !to?.closest?.("[data-select-list]")) close();
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLSelectElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || !fine || event.ctrlKey || event.metaKey) return;
    const { key, altKey } = event;
    let next: PopupStart | null = null;
    if (open) {
      // Список ещё грузится: Escape закрывает только его, клавиши открытия и Home/End значение не меняют
      if (key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); }
      else if (OPEN_KEYS.has(key) || key === "Home" || key === "End") event.preventDefault();
      return;
    }
    if (OPEN_KEYS.has(key)) next = {};
    else if (key === "Home") next = { pick: "first" };
    else if (key === "End") next = { pick: "last" };
    else if (key.length === 1 && !altKey) next = { key };
    if (!next) return;
    event.preventDefault();
    event.stopPropagation();
    setStart(next);
  };

  return (
    <span className={`${WRAP[variant]} ${wrapperClassName}`}>
      <select ref={setRef} {...props}
        onMouseDown={handleMouseDown} onPointerDown={handlePointerDown} onPointerEnter={handlePointerEnter} onKeyDown={handleKeyDown} onBlur={handleBlur}
        data-select-open={open || undefined}
        className={`${BASE} ${VARIANT[variant]} ${className}`}>
        {children}
      </select>
      <ChevronDown
        aria-hidden
        strokeWidth={1.8}
        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted transition-transform duration-150 peer-disabled:text-subtle ${open ? "rotate-180" : ""} ${ICON[variant]}`}
      />
      {open && el && start && (
        <Suspense fallback={null}>
          <SelectPopup select={el} start={start} textClass={LIST_TEXT[variant]} onClose={close} />
        </Suspense>
      )}
    </span>
  );
});

export default SelectBox;
