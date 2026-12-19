import { lazy, type ComponentType } from "react";
import { guardChunk, isChunkLoadError, recoverFromChunkError } from "./preloadRecovery";

/**
 * React.lazy для чанков: если чанк не загрузился после деплоя, страница перезагружается один раз
 * (или показывает плашку «Вышло обновление») — без падения дерева React.
 *
 * Без `failed` компонент остаётся в Suspense-fallback. Если fallback небезопасно показывать долго
 * (AccessSlot: исходная кнопка без ограничений тарифа), `failed` — нейтральная замена, которую
 * React покажет вместо компонента, пока идёт перезагрузка или висит плашка.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyChunk<T extends ComponentType<any>>(load: () => Promise<{ default: T }>, failed?: T) {
  if (!failed) return lazy(() => guardChunk(load()));
  return lazy(() => load().catch((error: unknown) => {
    if (!isChunkLoadError(error)) throw error;
    recoverFromChunkError(error);
    return { default: failed };
  }));
}
