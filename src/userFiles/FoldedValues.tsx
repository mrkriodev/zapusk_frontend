import { ChevronDown, ChevronUp } from "lucide-react";
import { useId, type ReactNode } from "react";
import { t } from "../i18n/i18n";
import type { DocItem } from "./docItems";
import { foldedLabel } from "./texts";

type Props = { items: DocItem[]; open: boolean; onToggle: () => void; row: (item: DocItem) => ReactNode };

/** Свёрнутые значения «Как я понял» (card=folded, T194): кнопка-строка и список под ней. Нет свёрнутых — ничего. */
export function FoldedValues({ items, open, onToggle, row }: Props) {
  const listId = useId();
  if (!items.length) return null;
  const Icon = open ? ChevronUp : ChevronDown;
  return (
    <div data-folded={items.length} className="mt-2">
      <button type="button" data-folded-toggle aria-expanded={open} aria-controls={listId} onClick={onToggle}
        className="inline-flex min-h-9 items-center gap-1 rounded-full text-sm text-accent-text underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent">
        <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
        {open ? t("Скрыть значения для проверки") : foldedLabel(items.length)}
      </button>
      {open && (
        <div id={listId}>
          <p className="mt-1 text-xs text-muted">{t("Без единицы и поля Лаборатории или с низкой уверенностью — сверьте с файлом")}</p>
          <ul data-folded-list className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2 sm:gap-x-2">
            {items.map(row)}
          </ul>
        </div>
      )}
    </div>
  );
}
