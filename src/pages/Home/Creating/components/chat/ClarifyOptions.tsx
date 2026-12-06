import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { PencilLine } from "lucide-react";
import { getLang, t } from "../../../../../i18n/i18n";
import { useGetMaterialsQuery } from "../../../../../viewer/studio/props/materialsApi";
import { clarifyOptions, type ClarifyOption } from "./clarifyOptionsData";
import type { ClarifyItem } from "./MessageItem";

type Props = {
  item: ClarifyItem;
  /** Выбран вариант: строка «<поле>: <значение>» для /chat */
  onPick: (text: string, option: ClarifyOption) => void;
  /** «Другое значение»: префикс «<поле>: » в строку диалога */
  onOther: (prefix: string) => void;
  onClose: () => void;
};

/** Варианты для чипа «Нужно уточнить» (T128): поповер на широком экране, нижний лист на узком. Отдельный чанк. */
export default function ClarifyOptions({ item, onPick, onOther, onClose }: Props) {
  const id = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // Справочник материалов — та же ручка, что у «Свойств» Студии (GET /materials)
  const materials = useGetMaterialsQuery(getLang(), { skip: item.key !== "material" });
  const options = useMemo(() => clarifyOptions(item, materials.data?.items), [item, materials.data?.items]);
  const prefix = `${item.label}: `;
  const rows = useMemo(() => [...options.map((option) => ({ kind: "option" as const, option })), { kind: "other" as const }], [options]);
  const [cursor, setActive] = useState(0);
  // Список материалов догружается: курсор не выходит за последний пункт
  const active = Math.min(cursor, rows.length - 1);

  useEffect(() => { listRef.current?.focus({ preventScroll: true }); }, []);
  // Широкий экран: поповер у чипа в координатах окна, чтобы его не обрезала прокрутка ленты;
  // снизу мало места — открывается вверх. Узкий экран: нижний лист из CSS, координаты сбрасываются.
  useLayoutEffect(() => {
    const place = () => {
      const panel = panelRef.current;
      const anchor = panel?.closest("[data-clarify-chip]")?.getBoundingClientRect();
      if (!panel || !anchor) return;
      if (window.innerWidth < 640) {
        panel.style.left = panel.style.top = "";
        return;
      }
      const gap = 6;
      const { width, height } = panel.getBoundingClientRect();
      const below = window.innerHeight - anchor.bottom;
      const up = below < height + gap + 8 && anchor.top > below;
      panel.style.left = `${Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8))}px`;
      panel.style.top = `${up ? Math.max(8, anchor.top - height - gap) : anchor.bottom + gap}px`;
      panel.dataset.placement = up ? "top" : "bottom";
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [rows.length]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  // Клик мимо поповера и мимо чипа закрывает его
  useEffect(() => {
    const down = (event: PointerEvent) => {
      const target = event.target as Node;
      if (listRef.current?.closest("[data-clarify-chip]")?.contains(target)) return;
      onClose();
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [onClose]);

  // Чип, к которому привязан список: его кнопка получает фокус после Esc
  const chip = () => listRef.current?.closest("[data-clarify-chip]") ?? null;
  const choose = (index: number) => {
    const row = rows[index];
    if (!row) return;
    if (row.kind === "other") onOther(prefix);
    else onPick(`${prefix}${row.option.send}`, row.option);
  };

  const keyDown = (event: ReactKeyboardEvent) => {
    const last = rows.length - 1;
    const moves: Record<string, () => number> = {
      ArrowDown: () => (active >= last ? 0 : active + 1),
      ArrowUp: () => (active <= 0 ? last : active - 1),
      Home: () => 0,
      End: () => last,
    };
    if (moves[event.key]) {
      event.preventDefault();
      setActive(moves[event.key]());
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(active);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      chip()?.querySelector<HTMLButtonElement>("button[aria-haspopup]")?.focus();
    } else if (event.key === "Tab") {
      onClose();
    }
  };

  const title = t("Варианты: {name}", { name: item.title ?? t(item.label) });
  return (
    <>
      {/* Узкий экран: нижний лист с затемнением */}
      <div className="fixed inset-0 z-[60] bg-black/30 sm:hidden" aria-hidden="true" onClick={onClose} />
      <div
        ref={panelRef}
        data-testid="clarify-options"
        className="fixed inset-x-0 bottom-0 z-[61] max-h-[70vh] overflow-hidden rounded-t-2xl bg-card pb-[env(safe-area-inset-bottom)] text-ink shadow-[0_-8px_40px_rgb(0_0_0/0.18)] ring-1 ring-line sm:inset-x-auto sm:bottom-auto sm:w-64 sm:rounded-2xl sm:pb-0 sm:shadow-[0_12px_40px_rgb(0_0_0/0.14)]"
      >
        <p id={`${id}-title`} className="border-b border-line px-4 py-3 text-sm font-medium sm:px-3 sm:py-2 sm:text-xs sm:text-ink-2">{title}</p>
        <ul
          ref={listRef}
          role="listbox"
          tabIndex={-1}
          aria-labelledby={`${id}-title`}
          aria-activedescendant={`${id}-${active}`}
          onKeyDown={keyDown}
          className="max-h-[calc(70vh-3rem)] overflow-y-auto py-1 outline-none sm:max-h-72"
        >
          {rows.map((row, index) => {
            const isActive = index === active;
            const base = `flex min-h-11 cursor-pointer items-center gap-2 px-4 py-2 text-[15px] sm:min-h-0 sm:px-3 sm:py-1.5 sm:text-[13px] ${isActive ? "bg-panel" : ""}`;
            if (row.kind === "other") {
              return (
                <li key="other" id={`${id}-${index}`} data-index={index} role="option" aria-selected={isActive}
                  onPointerMove={() => setActive(index)} onClick={() => choose(index)}
                  className={`${base} mt-1 border-t border-line text-ink-2`}>
                  <PencilLine className="h-4 w-4 shrink-0" strokeWidth={1.7} aria-hidden="true" />
                  <span>{t("Другое значение")}</span>
                </li>
              );
            }
            const { option } = row;
            return (
              <li key={option.send} id={`${id}-${index}`} data-index={index} role="option" aria-selected={isActive}
                data-value={option.send}
                onPointerMove={() => setActive(index)} onClick={() => choose(index)}
                className={base}>
                {/* T189: галочка у пункта под курсором выглядела как уже выбранное значение («этанол», хотя топливо
                    не задано). Чип открывается только для незаданного поля — курсор показываем фоном, без галочки. */}
                <span className="min-w-0 flex-1 truncate">{option.label}</span>
                {option.hint && <span className="shrink-0 text-xs text-muted">{option.hint}</span>}
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
