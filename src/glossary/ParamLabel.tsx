import { Suspense, useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { lazyChunk } from "../utils/lazyChunk";
import { t } from "../i18n/i18n";
import { glossaryEntry, useParamGlossary } from "./paramGlossary";

// Карточка грузится отдельным чанком при первом наведении или нажатии: в главном чанке только кнопка «i».
const loadCard = () => import("./ParamCard");
const ParamCard = lazyChunk(loadCard);

const HOVER_DELAY = 300;
const LEAVE_DELAY = 150;

interface Props {
  /** Название параметра, как его показывает интерфейс */
  label: string;
  /** Ключ глоссария: поле детали или параметр генерации */
  glossaryKey: string;
  /** Изделие: для его полей сначала ищется `product.field` */
  product?: string | null;
  /** Единица из каталога, если в глоссарии её нет */
  unit?: string | null;
  /** Текст сразу после названия, например единица в скобках; в карточку не попадает */
  suffix?: string;
  className?: string;
  /** Касание названия тоже открывает карточку (выключено там, где название само по себе — кнопка) */
  nameTap?: boolean;
  /** Писать в консоль, если ключа нет в глоссарии */
  warn?: boolean;
}

/** Название параметра с кнопкой «i» и карточкой из глоссария (T76). Нет записи в глоссарии — просто название. */
export default function ParamLabel({ label, glossaryKey, product, unit, suffix = "", className, nameTap = true, warn = true }: Props) {
  const glossary = useParamGlossary();
  const item = glossaryEntry(glossary, glossaryKey, product, warn);
  const [mode, setMode] = useState<null | "hover" | "pinned">(null);
  const [focusCard, setFocusCard] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const namePointer = useRef<string>("mouse");
  const cardId = useId();

  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (!item) return <span className={className}>{label}{suffix}</span>;

  const text = `${label}${suffix}`;
  const cut = text.trimEnd().lastIndexOf(" ") + 1;
  const head = text.slice(0, cut);
  const tail = text.slice(cut);

  const enter = (event: ReactPointerEvent) => {
    if (event.pointerType !== "mouse") return;
    void loadCard();
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMode((value) => value ?? "hover"), HOVER_DELAY);
  };
  const leave = (event: ReactPointerEvent) => {
    if (event.pointerType !== "mouse") return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMode((value) => (value === "hover" ? null : value)), LEAVE_DELAY);
  };
  const close = () => {
    window.clearTimeout(timer.current);
    setMode(null);
    setFocusCard(false);
  };
  const toggle = (keyboard: boolean) => {
    window.clearTimeout(timer.current);
    if (mode === "pinned") return close();
    setFocusCard(keyboard);
    setMode("pinned");
  };

  return (
    <span ref={wrapRef} className={className} onPointerEnter={enter} onPointerLeave={leave}>
      <span
        onPointerDown={(event) => { namePointer.current = event.pointerType; }}
        onClick={(event) => {
          if (!nameTap || namePointer.current === "mouse") return;
          event.preventDefault();
          event.stopPropagation();
          toggle(false);
        }}
      >
        {head}
        {/* Последнее слово и «i» не разрываются переносом строки */}
        <span className="whitespace-nowrap">
          {tail}
          <button
            ref={buttonRef}
            type="button"
            data-param-info={glossaryKey}
            aria-label={t("Что означает «{name}»", { name: label })}
            aria-expanded={mode !== null}
            aria-controls={mode ? cardId : undefined}
            aria-describedby={mode ? `${cardId}-text` : undefined}
            onPointerDown={() => { void loadCard(); }}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              toggle(event.detail === 0);
            }}
            className={`relative ml-1 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border align-[-3px] font-serif text-[11px] font-semibold not-italic leading-none transition-colors before:absolute before:-inset-2 before:content-[''] hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${mode ? "border-accent text-accent" : "border-line-strong text-muted"}`}
          >
            i
          </button>
        </span>
      </span>
      {mode && (
        <Suspense fallback={null}>
          <ParamCard
            id={cardId}
            anchorRef={buttonRef}
            ownerRef={wrapRef}
            item={item}
            label={label}
            unit={item.unit || unit || null}
            focusOnOpen={focusCard}
            onClose={close}
            onPointerEnter={(event) => { if (event.pointerType === "mouse") window.clearTimeout(timer.current); }}
            onPointerLeave={leave}
          />
        </Suspense>
      )}
    </span>
  );
}
