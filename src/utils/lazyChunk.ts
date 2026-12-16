import { lazy, type ComponentType } from "react";
import { guardChunk } from "./preloadRecovery";

/**
 * React.lazy для чанков: если чанк не загрузился после деплоя, компонент остаётся в Suspense-fallback,
 * а страница перезагружается один раз (или показывает плашку «Вышло обновление») — без падения дерева React.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyChunk<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(() => guardChunk(load()));
}
