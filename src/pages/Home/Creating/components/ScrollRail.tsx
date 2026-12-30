import { useCallback, useEffect, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { getLocale, t } from "../../../../i18n/i18n";
import type { RailAnswer } from "../utils/railAnswers";

const STEP = 8; // высота одной риски, px; при длинной переписке риски плотнее, число их не меняется
const CARD_HALF = 56; // половина высоты карточки: у края списка она не выходит за него

function timeLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const time = date.toLocaleTimeString(getLocale(), { hour: "2-digit", minute: "2-digit" });
  if (date.toDateString() === new Date().toDateString()) return time;
  return `${date.toLocaleDateString(getLocale(), { day: "numeric", month: "short" })}, ${time}`;
}

/** Риски у левого края вместо полосы прокрутки справа (от lg; на телефоне остаётся обычная прокрутка).
 *  Одна риска — один ответ системы, тёмная — тот, что сейчас на экране. Наведение показывает вопрос, начало ответа и время;
 *  клик и перетаскивание ведут к ответу, с клавиатуры — стрелки, PageUp/PageDown, Home/End. */
export function ScrollRail({ target, controls, answers }: { target: RefObject<HTMLElement | null>; controls: string; answers: RailAnswer[] }) {
  const [{ step, active, height }, setRail] = useState({ step: 0, active: 0, height: 0 });
  const [hover, setHover] = useState<number | null>(null);

  // Положение ответа в прокрутке; строки нет на экране (её заменила карточка «Как я понял») — конец списка
  const topOf = useCallback((el: HTMLElement, id: string) => {
    const row = el.querySelector(`[data-message-id="${CSS.escape(id)}"]`);
    const max = el.scrollHeight - el.clientHeight;
    return row ? Math.min(max, Math.max(0, row.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 12)) : max;
  }, []);

  useEffect(() => {
    const el = target.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollHeight - el.clientHeight;
      const next = max > 4 && answers.length ? Math.min(STEP, (el.clientHeight * 0.8) / answers.length) : 0;
      let at = 0;
      if (next) {
        // Читаемый ответ — последний, начавшийся выше трети экрана; в самом низу — последний
        const line = el.getBoundingClientRect().top + el.clientHeight / 3;
        if (el.scrollTop >= max - 2) at = answers.length - 1;
        else answers.forEach((answer, index) => {
          const row = el.querySelector(`[data-message-id="${CSS.escape(answer.id)}"]`);
          if (row && row.getBoundingClientRect().top <= line) at = index;
        });
      }
      setRail((prev) => (prev.step === next && prev.active === at && prev.height === el.clientHeight ? prev : { step: next, active: at, height: el.clientHeight }));
    };
    // Высота содержимого меняется без изменения самого списка: следим и за его строками
    const sizes = new ResizeObserver(update);
    const watch = () => { sizes.disconnect(); sizes.observe(el); [...el.children].forEach((child) => sizes.observe(child)); update(); };
    const rows = new MutationObserver(watch);
    rows.observe(el, { childList: true });
    el.addEventListener("scroll", update, { passive: true });
    watch();
    return () => { sizes.disconnect(); rows.disconnect(); el.removeEventListener("scroll", update); };
  }, [target, answers]);

  const count = answers.length;
  if (!step || !count) return null;

  const goTo = (index: number) => {
    const el = target.current;
    const answer = answers[Math.min(count - 1, Math.max(0, index))];
    if (el && answer) el.scrollTo({ top: topOf(el, answer.id) });
  };
  const indexAt = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return Math.min(count - 1, Math.max(0, Math.floor((event.clientY - box.top) / step)));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const el = target.current;
    if (!el) return;
    const page = el.clientHeight * 0.9;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = Math.min(count - 1, Math.max(0, (hover ?? active) + (event.key === "ArrowDown" ? 1 : -1)));
      setHover(next);
      goTo(next);
      return;
    }
    if (event.key === "Escape") { setHover(null); return; }
    const top = ({ PageDown: el.scrollTop + page, PageUp: el.scrollTop - page, Home: 0, End: el.scrollHeight } as Record<string, number>)[event.key];
    if (top === undefined) return;
    event.preventDefault();
    setHover(null);
    el.scrollTo({ top });
  };

  const shown = hover === null ? null : answers[Math.min(hover, count - 1)];
  const railTop = (height - count * step) / 2;
  const cardTop = hover === null ? 0 : Math.min(height - CARD_HALF - 4, Math.max(CARD_HALF + 4, railTop + (hover + 0.5) * step));

  return (
    <>
      <div role="scrollbar" tabIndex={0} aria-label={t("Ответы системы")} aria-controls={controls} aria-orientation="vertical"
        aria-valuemin={1} aria-valuemax={count} aria-valuenow={active + 1} aria-valuetext={answers[active]?.title || answers[active]?.text} data-scroll-rail
        onKeyDown={onKeyDown} onBlur={() => setHover(null)}
        onPointerDown={(event) => { if (event.button !== 0) return; event.currentTarget.setPointerCapture(event.pointerId); goTo(indexAt(event)); }}
        onPointerMove={(event) => { const index = indexAt(event); setHover(index); if (event.currentTarget.hasPointerCapture(event.pointerId) && index !== hover) goTo(index); }}
        onPointerLeave={() => setHover(null)}
        className="absolute left-0 top-1/2 z-10 hidden -translate-y-1/2 cursor-pointer touch-none select-none rounded pl-2 pr-1 focus-visible:outline-2 focus-visible:outline-accent lg:block">
        {answers.map((answer, index) => (
          <span key={answer.id} data-active={index === active || undefined} style={{ height: step }} className="flex w-3 items-center">
            <span className={`h-px transition-[width,background-color] ${index === active || index === hover ? "w-3 bg-ink" : "w-2 bg-line-strong"}`} />
          </span>
        ))}
      </div>
      {shown && (
        <div role="tooltip" data-rail-card style={{ top: cardTop }}
          className="pointer-events-none absolute left-7 z-20 hidden w-[280px] -translate-y-1/2 rounded-2xl bg-card px-3.5 py-3 shadow-lg ring-1 ring-line lg:block">
          {shown.title && <p className="truncate text-sm font-semibold text-ink">{shown.title}</p>}
          <p className="mt-0.5 line-clamp-2 break-words text-sm leading-snug text-ink-2">{shown.text}</p>
          <p className="mt-1 text-xs text-muted">{timeLabel(shown.time)}</p>
        </div>
      )}
    </>
  );
}
