// Tab и Shift+Tab по кругу внутри окна или группы: фокус не уходит на страницу под ним
const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

export function trapTab(event: { key: string; shiftKey: boolean; preventDefault: () => void }, box: HTMLElement | null) {
  if (event.key !== "Tab" || !box) return;
  // Блок на весь экран закрывает остальное окно: Tab ходит только по нему
  const area = box.querySelector<HTMLElement>("[data-fullscreen='on']") ?? box;
  const list = Array.from(area.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.hidden && el.getClientRects().length > 0);
  if (!list.length) {
    event.preventDefault();
    return;
  }
  const first = list[0];
  const last = list[list.length - 1];
  const active = document.activeElement;
  const outside = !active || !area.contains(active);
  if (event.shiftKey ? outside || active === first : outside || active === last) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}
