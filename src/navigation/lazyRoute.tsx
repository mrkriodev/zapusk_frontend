import { lazy, useState, type ComponentType } from "react";

/**
 * React.lazy с предзагрузкой: preload() начинает загрузку чанка заранее (main.tsx — до первого рендера),
 * и если чанк уже пришёл, страница рисуется сразу, без кадра Suspense-fallback.
 * Так при прямом открытии пререндеренной страницы (справочник, Инструкция) пререндер сменяется готовой страницей,
 * а не пустой областью с индикатором, пока грузится чанк.
 */
export function lazyRoute<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  let loaded: ComponentType<P> | null = null;
  let promise: Promise<{ default: ComponentType<P> }> | null = null;
  // Неудача не запоминается: следующий вызов (рендер через React.lazy) загружает заново
  const preload = () => (promise ??= load().then(
    (m) => { loaded = m.default; return m; },
    (e: unknown) => { promise = null; throw e; },
  ));
  const Lazy = lazy(preload);
  function Route(props: P) {
    // Выбор фиксируется при монтировании: иначе после загрузки чанка перерисовка сменила бы <Lazy> на <Page>
    // и страница смонтировалась бы заново (потеря состояния калькулятора и т. п.)
    const [Page] = useState(() => loaded);
    return Page ? <Page {...props} /> : <Lazy {...props} />;
  }
  return Object.assign(Route, { preload });
}
