import { Suspense, type ComponentProps } from "react";
import { lazyChunk } from "../utils/lazyChunk";

// T132: интерфейс пробного режима и тарифа FREE — отдельным чанком, основной не растёт.
// Обёртка над кнопкой (launch | plan): пока чанк грузится и если ограничения нет — исходная кнопка.
const Slot = lazyChunk(() => import("./AccessUI"));

/** Любой элемент пробного режима и тарифа по ui: host | bar | launch | note | plan */
export const AccessSlot = (props: ComponentProps<typeof Slot>) => <Suspense fallback={props.children}><Slot {...props} /></Suspense>;
