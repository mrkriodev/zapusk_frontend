import { Suspense, type ComponentProps, type ReactNode } from "react";
import { lazyChunk } from "../utils/lazyChunk";

/**
 * Чанк ограничений не загрузился (вкладка со старым фронтом после деплоя): страница перезагружается
 * или висит плашка «Вышло обновление». Исходную кнопку без проверки пробного режима и тарифа не даём
 * нажать — она видна приглушённой и недоступной (inert); host | bar | note — ничего не показываем.
 */
function SlotUnavailable(props: { children?: ReactNode; wide?: boolean }) {
  if (!props.children) return null;
  return (
    <span inert aria-disabled="true" data-testid="access-slot-unavailable"
      className={`pointer-events-none select-none opacity-50 ${props.wide ? "flex w-full [&>*]:w-full" : "inline-flex"}`}>
      {props.children}
    </span>
  );
}

// T132: интерфейс пробного режима и тарифа FREE — отдельным чанком, основной не растёт.
// Обёртка над кнопкой (launch | plan): пока чанк грузится и если ограничения нет — исходная кнопка;
// чанк не загрузился — нейтральная замена SlotUnavailable.
const Slot = lazyChunk(() => import("./AccessUI"), SlotUnavailable as typeof import("./AccessUI").default);

/** Любой элемент пробного режима и тарифа по ui: host | bar | launch | note | plan */
export const AccessSlot = (props: ComponentProps<typeof Slot>) => <Suspense fallback={props.children}><Slot {...props} /></Suspense>;
