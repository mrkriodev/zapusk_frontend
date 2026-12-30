import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { t } from "../i18n/i18n";
import { selectedText } from "./selectionText";

const QUOTE_LIMIT = 600; // длиннее — обрезаем: вопрос с цитатой остаётся читаемым и помещается в адрес
const GAP = 8;

type Props = {
  /** Область с ответами; действия появляются только у выделения внутри [data-answer] */
  target: RefObject<HTMLElement | null>;
  /** «Цитировать в вопросе»: начало вопроса с цитатой в поле ввода; undefined — поле закрыто, кнопки нет */
  onQuote?: (prefix: string) => void;
  /** Вопрос в Ядро знаний; undefined — открыть Ядро знаний в новой вкладке, диалог остаётся на месте */
  onAsk?: (question: string) => void;
  /** Ядро уже отвечает — новый вопрос пока не примет */
  askDisabled?: boolean;
};

/** Действия над текстом ответа, выделенным мышью: процитировать в вопросе, спросить Ядро знаний, проверить источники */
export default function SelectionActions({ target, onQuote, onAsk, askDisabled }: Props) {
  const [found, setFound] = useState<{ text: string; x: number; left: number; top: number; bottom: number } | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const shown = found !== null;

  useEffect(() => {
    const onUp = (event: PointerEvent) => {
      if (event.button !== 0 || event.pointerType === "touch" || bar.current?.contains(event.target as Node)) return;
      // Выделение обновляется после отпускания кнопки: клик по выделенному тексту его снимает
      window.setTimeout(() => {
        const area = target.current;
        const selection = window.getSelection();
        if (!area || !selection?.rangeCount || selection.isCollapsed) return setFound(null);
        const range = selection.getRangeAt(0);
        const start = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
        const text = selectedText(range);
        const answer = start?.closest("[data-answer]");
        if (!text || !answer || !area.contains(answer)) return setFound(null);
        const rect = range.getBoundingClientRect();
        const view = area.getBoundingClientRect();
        setFound({
          text: text.length > QUOTE_LIMIT ? `${text.slice(0, QUOTE_LIMIT).trimEnd()}…` : text,
          x: rect.left + rect.width / 2, left: answer.getBoundingClientRect().left, top: Math.max(rect.top, view.top), bottom: Math.min(rect.bottom, view.bottom),
        });
      });
    };
    document.addEventListener("pointerup", onUp);
    return () => document.removeEventListener("pointerup", onUp);
  }, [target]);

  useEffect(() => {
    if (!shown) return;
    const hide = () => setFound(null);
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") hide(); };
    const onSelection = () => { if (window.getSelection()?.isCollapsed) hide(); };
    document.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    document.addEventListener("keydown", onKey);
    document.addEventListener("selectionchange", onSelection);
    return () => {
      document.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("selectionchange", onSelection);
    };
  }, [shown]);

  // Над выделением; не хватает места — под ним. По ширине не выходит за окно и не заходит на меню слева от ответа
  useEffect(() => {
    const el = bar.current;
    if (!el || !found) return;
    const { offsetWidth: width, offsetHeight: height } = el;
    const above = found.top - height - GAP;
    el.style.left = `${Math.max(GAP, Math.min(window.innerWidth - width - GAP, Math.max(found.left, found.x - width / 2)))}px`;
    el.style.top = `${above >= GAP ? above : Math.min(window.innerHeight - height - GAP, found.bottom + GAP)}px`;
    el.style.visibility = "visible";
  }, [found]);

  if (!found) return null;

  const run = (action: () => void) => () => {
    action();
    window.getSelection()?.removeAllRanges();
    setFound(null);
  };
  const ask = (question: string) => {
    if (onAsk) onAsk(question);
    else window.open(`/knowledge?ask=${encodeURIComponent(question)}`, "_blank", "noopener");
  };
  const button = "whitespace-nowrap px-3 text-left py-2 text-[13px] font-medium text-ink transition-colors enabled:hover:bg-panel focus-visible:bg-panel focus-visible:outline-none disabled:opacity-40";

  return createPortal(
    <div ref={bar} role="toolbar" aria-label={t("Действия с выделенным текстом")} data-selection-actions style={{ visibility: "hidden" }}
      onMouseDown={(event) => event.preventDefault()}
      className="fixed z-50 flex flex-col divide-y divide-line text-left sm:flex-row sm:divide-x sm:divide-y-0 overflow-hidden rounded-xl bg-card shadow-lg ring-1 ring-line">
      {onQuote && <button type="button" className={button} onClick={run(() => onQuote(`«${found.text}» — `))}>{t("Цитировать в вопросе")}</button>}
      <button type="button" className={button} disabled={askDisabled} onClick={run(() => ask(t("Объясни подробнее: «{text}»", { text: found.text })))}>{t("Спросить Ядро знаний")}</button>
      <button type="button" className={button} disabled={askDisabled} onClick={run(() => ask(t("Какие источники подтверждают или опровергают: «{text}»?", { text: found.text })))}>{t("Проверить источники")}</button>
    </div>,
    document.body,
  );
}
