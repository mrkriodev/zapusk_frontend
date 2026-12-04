import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { BookOpen } from "lucide-react";
import { Link } from "react-router-dom";
import { getLang, t } from "../i18n/i18n";
import type { GlossaryItem } from "./paramGlossary";
import MathText from "../math/MathText";

const WIDTH = 320;
const GAP = 8;
const EDGE = 8;

interface Props {
  id: string;
  anchorRef: RefObject<HTMLButtonElement | null>;
  ownerRef: RefObject<HTMLSpanElement | null>;
  item: GlossaryItem;
  label: string;
  unit: string | null;
  focusOnOpen: boolean;
  onClose: () => void;
  onPointerEnter: (event: ReactPointerEvent) => void;
  onPointerLeave: (event: ReactPointerEvent) => void;
}

/** Вопрос для RAG-чата ядра знаний: «Что такое <параметр> в ЖРД?» */
function question(label: string) {
  // «Давление в камере» → «давление в камере», а аббревиатуры (O/F, Pe) не трогаем
  const name = getLang() !== "zh" && /^\p{Lu}\p{Ll}/u.test(label) ? label[0].toLowerCase() + label.slice(1) : label;
  return t("Что такое {name} в ЖРД?", { name });
}

/**
 * Карточка параметра (по стилю подсказки «Что означает показатель» из PR #47): fixed с поправкой на края окна,
 * открывается над кнопкой, если снизу нет места. Закрывается по Escape, нажатию вне неё, прокрутке и изменению окна.
 */
export default function ParamCard({ id, anchorRef, ownerRef, item, label, unit, focusOnOpen, onClose, onPointerEnter, onPointerLeave }: Props) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  // Внутри модального <dialog> карточка должна жить в нём же: иначе её перекроет верхний слой диалога
  const [container, setContainer] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    setContainer(anchor.closest("dialog") ?? document.body);
    const r = anchor.getBoundingClientRect();
    const width = Math.min(WIDTH, window.innerWidth - EDGE * 2);
    const left = Math.min(Math.max(EDGE, r.left + r.width / 2 - width / 2), window.innerWidth - width - EDGE);
    setPos({ top: r.bottom + GAP, left, width });
  }, [anchorRef]);

  // Не хватает места снизу — над кнопкой
  useLayoutEffect(() => {
    const card = cardRef.current;
    const anchor = anchorRef.current;
    if (!pos || !card || !anchor) return;
    const h = card.offsetHeight;
    if (pos.top + h <= window.innerHeight - EDGE) return;
    const above = Math.max(EDGE, anchor.getBoundingClientRect().top - GAP - h);
    if (above !== pos.top) setPos({ ...pos, top: above });
  }, [pos, anchorRef]);

  useEffect(() => {
    if (focusOnOpen && pos) cardRef.current?.focus({ preventScroll: true });
  }, [focusOnOpen, pos]);

  useEffect(() => {
    const inside = (target: EventTarget | null) => target instanceof Node && (cardRef.current?.contains(target) || ownerRef.current?.contains(target));
    const outside = (event: PointerEvent) => { if (!inside(event.target)) onClose(); };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Escape закрывает только карточку, а не окно, в котором она открыта
      event.preventDefault();
      event.stopPropagation();
      const hadFocus = cardRef.current?.contains(document.activeElement);
      onClose();
      if (hadFocus) anchorRef.current?.focus();
    };
    const scroll = (event: Event) => { if (!(event.target instanceof Node && cardRef.current?.contains(event.target))) onClose(); };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", key, true);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose, anchorRef, ownerRef]);

  if (!container) return null;
  const source = item.sources?.find((value) => value.title)?.title;
  const ask = `/knowledge?ask=${encodeURIComponent(question(label))}`;

  return createPortal(
    <div
      ref={cardRef}
      id={id}
      role="dialog"
      aria-modal="false"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      tabIndex={-1}
      data-param-card=""
      style={pos ? { top: pos.top, left: pos.left, width: pos.width } : { visibility: "hidden", top: 0, left: 0 }}
      onClick={(event) => event.stopPropagation()}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      className="fixed z-[70] rounded-2xl bg-card p-4 text-left text-[13px] font-normal normal-case leading-snug tracking-normal text-ink shadow-[0_12px_40px_rgb(0_0_0/0.14)] outline-none ring-1 ring-line"
    >
      <p id={`${id}-title`} className="pr-1 text-sm font-medium text-ink">
        {label}
        {unit && <span className="font-normal text-muted"> · {unit}</span>}
      </p>
      <MathText id={`${id}-text`} text={item.text} className="mt-1.5 text-ink-2" />
      {(item.typical || item.default) && (
        <dl className="mt-2.5 space-y-1">
          {item.typical && <div><dt className="inline text-muted">{t("Типично")}: </dt><dd className="inline text-ink">{item.typical}</dd></div>}
          {item.default && <div><dt className="inline text-muted">{t("По умолчанию")}: </dt><dd className="inline text-ink">{item.default}</dd></div>}
        </dl>
      )}
      {source && <p className="mt-2.5 text-xs text-muted">{t("Источник")}: {source}</p>}
      <Link
        to={ask}
        onClick={onClose}
        className="mt-3 inline-flex items-center gap-1.5 rounded-sm font-medium text-ink underline decoration-accent decoration-2 underline-offset-[3px] hover:decoration-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <BookOpen aria-hidden className="h-3.5 w-3.5 text-accent" strokeWidth={1.8} />
        {t("Подробнее в ядре знаний")}
      </Link>
    </div>,
    container,
  );
}
