import { useCallback, useEffect, useState, type RefObject } from "react";

/** Раскрыт ли какой-то блок на весь экран (components/Fullscreen.tsx): окна под ним не закрываются по Esc */
export const isFullscreen = () => document.querySelector("[data-fullscreen='on']") !== null;

/**
 * Полный экран для одного блока: Fullscreen API браузера, а где его нет (iPhone) или браузер отказал — блок поверх
 * всего окна страницы. Выход — та же кнопка или Esc; Esc при этом не закрывает окно, в котором лежит блок.
 */
export function useFullscreen(ref: RefObject<HTMLElement | null>) {
  const [on, setOn] = useState(false);

  const close = useCallback(() => {
    if (document.fullscreenElement && document.fullscreenElement === ref.current) void document.exitFullscreen().catch(() => undefined);
    setOn(false);
  }, [ref]);

  const toggle = () => {
    if (on) return close();
    setOn(true);
    // Отказ не мешает: блок уже растянут на окно страницы стилями
    void ref.current?.requestFullscreen?.()?.catch(() => undefined);
  };

  useEffect(() => {
    if (!on) return;
    const el = ref.current;
    const onChange = () => { if (document.fullscreenElement !== el) setOn(false); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    };
    document.addEventListener("fullscreenchange", onChange);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [on, close, ref]);

  return { on, toggle };
}
