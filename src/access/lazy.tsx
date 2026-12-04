import { lazy, Suspense, type ComponentProps } from "react";

// T132: интерфейс пробного режима и тарифа FREE — отдельным чанком, основной не растёт.
// Обёртка над кнопкой (launch | plan | actions): пока чанк грузится и если ограничения нет — исходная кнопка.
const Slot = lazy(() => import("./AccessUI"));

/** Любой элемент пробного режима и тарифа по ui: host | bar | launch | note | plan | actions */
export const AccessSlot = (props: ComponentProps<typeof Slot>) => <Suspense fallback={props.children}><Slot {...props} /></Suspense>;
