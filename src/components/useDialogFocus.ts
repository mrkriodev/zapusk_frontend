import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0);
}

/** Фокус на [data-autofocus] или первый доступный элемент внутри root */
export function focusFirst(root: HTMLElement) {
  const first = root.querySelector<HTMLElement>("[data-autofocus]:not([disabled])") ?? focusables(root)[0];
  (first ?? root).focus({ preventScroll: true });
}

/** Tab и Shift+Tab по кругу внутри root; если внутри раскрыт блок на весь экран — только по нему */
export function trapTab(e: KeyboardEvent | { key: string; shiftKey: boolean; preventDefault: () => void }, dialog: HTMLElement) {
  if (e.key !== "Tab") return;
  const root = dialog.querySelector<HTMLElement>("[data-fullscreen='on']") ?? dialog;
  const items = focusables(root);
  if (!items.length) {
    e.preventDefault();
    root.focus();
    return;
  }
  const current = document.activeElement;
  const head = items[0];
  const tail = items[items.length - 1];
  if (e.shiftKey && (current === head || !root.contains(current))) {
    e.preventDefault();
    tail.focus();
  } else if (!e.shiftKey && (current === tail || !root.contains(current))) {
    e.preventDefault();
    head.focus();
  }
}

/** Открытые окна по порядку: клавиши обрабатывает только верхнее (окно подтверждения поверх карточки) */
const stack: HTMLElement[] = [];

/** Предыдущий элемент с фокусом: если поле окна взяло фокус через autoFocus раньше эффекта, вернуться надо на кнопку */
let focused: Element | null = null;
let before: Element | null = null;
const MODAL = '[aria-modal="true"],[role="dialog"],[role="alertdialog"],dialog[open]';
if (typeof document !== "undefined") {
  document.addEventListener("focusin", (e) => {
    if (e.target === focused) return;
    before = focused;
    focused = e.target as Element;
  }, true);
}

/**
 * Модальное окно с клавиатуры: при открытии фокус уходит внутрь (на поле с autoFocus, [data-autofocus]
 * или первый элемент), Tab и Shift+Tab ходят по кругу внутри окна, Escape закрывает (onClose = null —
 * окно Escape не закрывается, canClose = false — пока идёт запрос), при закрытии фокус возвращается
 * на элемент, с которого окно открыли.
 */
export function useDialogFocus(ref: RefObject<HTMLElement | null>, onClose: (() => void) | null, canClose = true) {
  const close = useRef(onClose);
  const allowed = useRef(canClose);
  useEffect(() => {
    close.current = onClose;
    allowed.current = canClose;
  });

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const active = document.activeElement;
    const opener = active && root.contains(active) ? before : active;
    const previous = opener instanceof HTMLElement && !root.contains(opener) ? opener : null;
    if (!root.contains(document.activeElement)) focusFirst(root);
    stack.push(root);
    const under = new Set(document.querySelectorAll(MODAL));

    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== root || e.defaultPrevented) return;
      // Фокус в окне без хука, открытом поверх этого (например, просмотр файла), — клавиши его, не наши.
      // Окна, которые были на странице до этого окна, лежат под ним: Escape из них закрывает верхнее окно
      const target = e.target instanceof Element ? e.target : null;
      const other = target && !root.contains(target) ? target.closest(MODAL) : null;
      if (other && !under.has(other)) return;
      if (e.key === "Escape") {
        if (!close.current || !allowed.current) return;
        e.preventDefault();
        close.current();
        return;
      }
      if (e.key === "Tab") trapTab(e, root);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      const i = stack.lastIndexOf(root);
      if (i >= 0) stack.splice(i, 1);
      if (previous && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [ref]);
}
