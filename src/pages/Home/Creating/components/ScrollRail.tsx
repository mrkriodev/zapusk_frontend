import { useEffect, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { t } from "../../../../i18n/i18n";

const STEP = 8; // высота одной риски, px

/** Прокрутка рисками у левого края вместо полосы справа (от lg; на телефоне остаётся обычная прокрутка).
 *  Тёмная риска — текущее место. Клик и перетаскивание прокручивают список, с клавиатуры — стрелки, PageUp/PageDown, Home/End. */
export function ScrollRail({ target, controls }: { target: RefObject<HTMLElement | null>; controls: string }) {
  const [{ count, active }, setRail] = useState({ count: 0, active: 0 });

  useEffect(() => {
    const el = target.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollHeight - el.clientHeight;
      const fit = Math.floor((el.clientHeight * 0.8) / STEP);
      const next = max > 4 ? Math.max(2, Math.min(40, fit, Math.round((el.scrollHeight / el.clientHeight) * 8))) : 0;
      const at = next ? Math.round(Math.min(1, Math.max(0, el.scrollTop / max)) * (next - 1)) : 0;
      setRail((prev) => (prev.count === next && prev.active === at ? prev : { count: next, active: at }));
    };
    // Высота содержимого меняется без изменения самого списка: следим и за его строками
    const sizes = new ResizeObserver(update);
    const watch = () => { sizes.disconnect(); sizes.observe(el); [...el.children].forEach((child) => sizes.observe(child)); update(); };
    const rows = new MutationObserver(watch);
    rows.observe(el, { childList: true });
    el.addEventListener("scroll", update, { passive: true });
    watch();
    return () => { sizes.disconnect(); rows.disconnect(); el.removeEventListener("scroll", update); };
  }, [target]);

  if (!count) return null;

  const goTo = (share: number) => {
    const el = target.current;
    el?.scrollTo({ top: Math.min(1, Math.max(0, share)) * (el.scrollHeight - el.clientHeight) });
  };
  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    goTo((event.clientY - box.top - STEP / 2) / (box.height - STEP));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const el = target.current;
    if (!el) return;
    const page = el.clientHeight * 0.9;
    const top = ({ ArrowDown: el.scrollTop + 60, ArrowUp: el.scrollTop - 60, PageDown: el.scrollTop + page, PageUp: el.scrollTop - page, Home: 0, End: el.scrollHeight } as Record<string, number>)[event.key];
    if (top === undefined) return;
    event.preventDefault();
    el.scrollTo({ top });
  };

  return (
    <div role="scrollbar" tabIndex={0} aria-label={t("Прокрутка")} aria-controls={controls} aria-orientation="vertical"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((active / (count - 1)) * 100)} data-scroll-rail
      onKeyDown={onKeyDown}
      onPointerDown={(event) => { if (event.button !== 0) return; event.currentTarget.setPointerCapture(event.pointerId); follow(event); }}
      onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && follow(event)}
      className="absolute left-0 top-1/2 z-10 hidden -translate-y-1/2 cursor-pointer touch-none select-none rounded pl-2 pr-1 focus-visible:outline-2 focus-visible:outline-accent lg:block">
      {Array.from({ length: count }, (_, index) => (
        <span key={index} data-active={index === active || undefined} style={{ height: STEP }} className="flex items-center">
          <span className={`h-px w-2 transition-colors ${index === active ? "bg-ink" : "bg-line-strong"}`} />
        </span>
      ))}
    </div>
  );
}
