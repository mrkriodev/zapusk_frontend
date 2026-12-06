import { useEffect, useState } from 'react';

declare global {
  interface Window {
    /** Только для e2e: укороченный интервал смены примеров, мс */
    __ZAPUSK_KB_PLACEHOLDER_MS__?: number;
  }
}

/** Интервал смены примера в поле поиска «Ядра знаний» */
export const PLACEHOLDER_INTERVAL_MS = 10_000;
const FADE_MS = 300;

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Пример вопроса, который меняется каждые 10 с с плавным fade. Пока поле в фокусе или в нём есть текст — не меняется.
 * При prefers-reduced-motion смена мгновенная. Возвращает текущий текст и флаг видимости для перехода opacity.
 */
export function useRotatingPlaceholder(items: string[], paused: boolean) {
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (paused || items.length < 2) return;
    const interval = window.__ZAPUSK_KB_PLACEHOLDER_MS__ ?? PLACEHOLDER_INTERVAL_MS;
    let fade: number | undefined;
    const timer = window.setInterval(() => {
      if (reducedMotion()) {
        setIndex((i) => (i + 1) % items.length);
        return;
      }
      setVisible(false);
      fade = window.setTimeout(() => {
        setIndex((i) => (i + 1) % items.length);
        setVisible(true);
      }, FADE_MS);
    }, interval);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(fade);
      setVisible(true);
    };
  }, [paused, items.length]);

  return { text: items[index % Math.max(items.length, 1)] ?? '', visible };
}
