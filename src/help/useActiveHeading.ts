import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useLocation } from "react-router-dom";

/** Заголовок считается текущим, когда его верх поднялся выше этой линии от верха области прокрутки, px */
const LINE = 96;
/** Сдвиг прокрутки больше этого после перехода по якорю — пользователь прокрутил сам, px */
const SLACK = 8;

/**
 * Текущий раздел статьи для оглавления «На этой странице»: последний h2, чей верх выше линии LINE
 * внутри области прокрутки. В начале статьи — первый раздел; прокручено до конца — последний.
 * Переход по якорю (#раздел, клик по пункту) выделяет раздел сразу и держит выделение, пока пользователь
 * сам не прокрутит страницу: иначе у разделов в конце статьи, которые не доходят до линии, выделение ушло бы на последний.
 */
export function useActiveHeading(container: RefObject<HTMLElement | null>, ids: string[], key: string) {
  const { hash } = useLocation();
  const hashId = decodeURIComponent(hash.replace(/^#/, ""));
  const [active, setActive] = useState<string | null>(null);
  /** Раздел, выбранный якорем, и положение прокрутки в этот момент (null — ещё не прокрутились к нему) */
  const pin = useRef<{ id: string; top: number | null } | null>(null);
  const idsKey = ids.join("|");

  useEffect(() => {
    const el = container.current;
    const list = idsKey ? idsKey.split("|") : [];
    if (!el || !list.length) return;
    pin.current = hashId && list.includes(hashId) ? { id: hashId, top: null } : null;
    let frame = 0;
    const compute = () => {
      frame = 0;
      const p = pin.current;
      if (p) {
        if (p.top === null) p.top = el.scrollTop;
        if (Math.abs(el.scrollTop - p.top) <= SLACK) { setActive(p.id); return; }
        pin.current = null;
      }
      const line = el.getBoundingClientRect().top + LINE;
      let current = list[0];
      for (const id of list) {
        const h = document.getElementById(id);
        if (h && h.getBoundingClientRect().top <= line) current = id;
      }
      // Прокручено до конца: последний раздел может так и не дойти до линии
      if (el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 2) current = list[list.length - 1];
      setActive(current);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(compute); };
    // Прокрутка к якорю (useHashScroll) идёт в эффекте того же рендера — считаем в следующем кадре
    frame = requestAnimationFrame(compute);
    el.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [container, idsKey, hashId, key]);

  /** Клик по пункту: выделить сразу, не дожидаясь прокрутки (в т. ч. по уже открытому якорю) */
  const select = useCallback((id: string) => {
    pin.current = { id, top: null };
    setActive(id);
  }, []);

  return { active, select };
}
