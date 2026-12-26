import { Suspense, useId, useMemo, useState } from "react";
import { lazyChunk } from "../../../../../utils/lazyChunk";
import { BookOpen, Download, Layers, RotateCcw } from "lucide-react";
import { KNOWLEDGE_RETRY, type DialogChatOut, type KnowledgeSource } from "../../../../../types/apiTypes/DialogTypes";
import type { Message } from "../../../../../types/apiTypes/MessageTypes";
import { t } from "../../../../../i18n/i18n";
import ParamLabel from "../../../../../glossary/ParamLabel";
import SourceBadge from "../../../../../userFiles/SourceBadge";
import MathText, { MathScope } from "../../../../../math/MathText";
import { localizeReply } from "../../../../../glossary/capabilityLabels";
import CadDownloadButton from "../../../../../cadDownload/CadDownloadButton";
import type { CadTarget } from "../../../../../cadDownload/cadDownloads";
import ErrorMessage from "./ErrorMessage";
import { seriesLinks, type SeriesAction } from "../../../../../designSeries/seriesLinks";
import { noEvidenceSourcesNote } from "../../../../../utils/noEvidenceNote";
import { CITE_TARGET, citationAnchor, sourceAuthors, sourceName } from "../../../../../knowledge/sourceInfo";
import { SourceExcerpt, SourceLinks, SourceOcrBadge } from "../../../../../knowledge/SourceParts";

/** Параметр из «Нужно уточнить»: `options` — допустимые значения из каталога полей (/capabilities) */
/** label/unit — как с бэкенда (уходят в /chat «<поле>: <значение>»); title/unitTitle — подпись на языке сайта из глоссария */
export type ClarifyItem = { key: string; label: string; unit?: string | null; title?: string; unitTitle?: string | null; options?: string[] | null };
/** Параметры, о которых спрашивает уточняющий вопрос ассистента: у каждого — «i» из глоссария (T76) и варианты (T128) */
export type ClarifyParams = {
  product?: string | null;
  items: ClarifyItem[];
  /** Отправить выбранный вариант строкой «<поле>: <значение>»; false — отправка сейчас недоступна */
  onPick?: (text: string) => boolean;
  /** «Другое значение»: префикс «<поле>: » в строку диалога */
  onOther?: (prefix: string) => void;
  /** Ответ на выбор ещё в пути: выбранный чип остаётся отмеченным */
  pending?: boolean;
};

// Чипы с вариантами — отдельный чанк; пока он грузится, показываются те же чипы без списка
const ClarifyChips = lazyChunk(() => import("./ClarifyChips"));
// «Серия вариантов» по кнопке под ответом — отдельный чанк
const DesignSeriesModal = lazyChunk(() => import("../../../../../designSeries/DesignSeriesModal"));

type MessageItemProps = {
  message: Message;
  /** Файл модели этого ответа (STL версии); null — версия не найдена, кнопки нет */
  cadDownload?: CadTarget | null;
  knowledge?: { status: DialogChatOut["knowledge_status"]; sources: KnowledgeSource[]; retry?: boolean };
  clarify?: ClarifyParams;
  /** T185/T186: повторить последний вопрос в Ядро знаний; undefined — кнопки нет */
  onRetryKnowledge?: () => void;
  retryDisabled?: boolean;
  /** T207 (d46): «Исправить параметры» у сообщения о неудачной генерации */
  onFixParams?: () => void;
  /** Тариф позволяет скачивать файлы (STEP вариантов серии) */
  canDownload?: boolean;
};

const knowledgeNotes: Partial<Record<DialogChatOut["knowledge_status"], string>> = {
  no_evidence: "В ядре знаний не нашлось подтверждения для этого ответа.",
  unavailable: "Ядро знаний сейчас недоступно, ответ без источников.",
};

export default function MessageItem({
    message,
    cadDownload,
    knowledge,
    clarify,
    onRetryKnowledge,
    retryDisabled = false,
    onFixParams,
    canDownload = false,
} : MessageItemProps){

    const isUser = message.role === "user"
    // Якоря [n] в блоке источников: «Цитата приведена в [k]» ведёт к фрагменту k этого сообщения
    const scope = useId().replace(/[^a-zA-Z0-9_-]/g, "")
    // no_evidence с фрагментами (бэкенд #282: SELECTED_ONLY_ANSWER): фрагменты найдены, ответа со ссылками нет
    const selectedOnly = knowledge?.status === "no_evidence" && knowledge.sources.length > 0
    // Пометка над фрагментами — только если текст ответа сам этого не объясняет (noEvidenceSourcesNote)
    const selectedNote = selectedOnly ? noEvidenceSourcesNote(message.content) : null
    const hasFile = Boolean(message.cad_state_id)
    // Ссылки API (/v1/…) в ответе: серия вариантов — кнопками под текстом, остальные — подписью без адреса
    const parsed = useMemo(() => (isUser ? { text: message.content, actions: [] } : seriesLinks(message.content)), [isUser, message.content])
    const [series, setSeries] = useState<SeriesAction | null>(null)

    // «Повторить» (T185) уходит на сервер текстом и хранится как сообщение пользователя —
    // в ленте это служебная отметка на языке сайта, а не пузырь со словом «Повторить»
    // T207 (d46): сбой генерации хранится в истории чата — показываем как ошибку, а не как обычный ответ
    if (!isUser && message.generation_failure) {
        return <ErrorMessage key={message.id} message={localizeReply(parsed.text)} onFix={onFixParams} fixDisabled={retryDisabled} />
    }

    if (isUser && message.content.trim() === KNOWLEDGE_RETRY) {
        return (
            <li key={message.id} data-service-note="knowledge-retry" className="mb-4 flex justify-center">
                <span className="inline-flex items-center gap-1.5 text-center text-xs text-muted">
                    <RotateCcw aria-hidden="true" className="h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
                    {t("Повторный запрос в Ядро знаний")}
                </span>
            </li>
        )
    }

    return(
    <li
    key={message.id}
    className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
     >
        <div
        className={`${
            isUser
            ? 'mb-4 max-w-[85%] rounded-2xl bg-panel px-4 py-3 text-ink sm:max-w-[75%]'
            : 'mb-4 w-full py-1 text-ink'
            }`}
        >
        {isUser ? (
            <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{message.content}</p>
        ) : (
            <MathText text={localizeReply(parsed.text)} className="whitespace-pre-wrap text-[15px] leading-relaxed" />
        )}
        {parsed.actions.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
                {parsed.actions.map((a) => (
                    <button key={`${a.kind}:${a.seriesId}`} type="button" data-series-action={a.kind} onClick={() => setSeries(a)}
                        className="inline-flex items-center gap-2 rounded-full bg-card px-4 py-1.5 text-sm text-ink ring-1 ring-line transition-colors hover:bg-panel focus-visible:outline-2 focus-visible:outline-accent">
                        <Layers aria-hidden="true" className="h-4 w-4" strokeWidth={1.7} />
                        {a.kind === "comparison" ? t("Сравнить варианты") : t("Открыть серию")}
                    </button>
                ))}
            </div>
        )}
        {series && (
            <Suspense fallback={null}>
                <DesignSeriesModal action={series} canDownload={canDownload} onClose={() => setSeries(null)} />
            </Suspense>
        )}
        {isUser && message.has_model_params && (
            <p className="mt-1.5 text-xs text-muted">{t("Прикреплён FEM-чертёж")}</p>
        )}
        {hasFile && cadDownload && (
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <CadDownloadButton target={cadDownload} testId="message-cad-download"
                    className="inline-flex items-center gap-2 rounded-full bg-accent-strong px-4 py-2 text-sm font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active disabled:cursor-not-allowed disabled:opacity-60">
                    <Download className="h-4 w-4" />
                    {t("Скачать модель")}
                </CadDownloadButton>
            </div>
        )}
        {clarify && clarify.items.length > 0 && (clarify.onPick
            ? <Suspense fallback={<ClarifyStatic clarify={clarify} />}><ClarifyChips clarify={clarify} /></Suspense>
            : <ClarifyStatic clarify={clarify} />)}
        {selectedNote && <p data-testid="knowledge-note" className="mt-2 text-xs text-muted">{t(selectedNote)}</p>}
        {knowledge && knowledge.sources.length > 0 && (
            <details className="mt-3 rounded-2xl bg-panel px-4 py-3 text-sm">
                <summary className="flex cursor-pointer items-center gap-2 font-medium text-ink">
                    <BookOpen className="h-4 w-4" strokeWidth={1.7} />
                    {selectedOnly
                        ? t("Найденные фрагменты ({count})", { count: knowledge.sources.length })
                        : t("Источники из ядра знаний ({count})", { count: knowledge.sources.length })}
                </summary>
                <ol className="mt-3 space-y-3">
                    {knowledge.sources.map((source, index) => {
                        const where = [sourceAuthors(source), source.chapter, source.page != null && source.origin !== "user_file" ? t("стр. {page}", { page: source.page }) : null].filter(Boolean);
                        return (
                        <li key={`${source.citation_id}-${source.chunk_id}`} id={citationAnchor(scope, source.citation_id)} tabIndex={-1} className={`border-t border-line pt-3 first:border-t-0 first:pt-0 ${CITE_TARGET}`}>
                            <p className="font-medium text-ink [overflow-wrap:anywhere]">[{source.citation_id}] {sourceName(source)} <SourceBadge source={source} /> <SourceOcrBadge source={source} /></p>
                            {/* Автор, раздел и страница; у файла пользователя место в файле — в метке источника */}
                            {where.length > 0 && (
                                <p className="text-xs text-muted [overflow-wrap:anywhere]">{where.join(" · ")}</p>
                            )}
                            <SourceLinks source={source} className="text-xs text-muted" />
                            <MathScope texts={[source.excerpt]}>
                                <SourceExcerpt sources={knowledge.sources} index={index} scope={scope} keepEmpty className="mt-1 whitespace-pre-wrap text-[13px] leading-snug text-ink-2" />
                            </MathScope>
                        </li>
                        );
                    })}
                </ol>
            </details>
        )}
        {knowledge && !selectedOnly && knowledgeNotes[knowledge.status] && (
            <p className="mt-2 text-xs text-muted">{t(knowledgeNotes[knowledge.status] ?? "")}</p>
        )}
        {knowledge?.retry && onRetryKnowledge && (
            <button type="button" data-testid="knowledge-retry" disabled={retryDisabled} onClick={onRetryKnowledge}
                className="mt-3 inline-flex items-center gap-2 rounded-full bg-card px-4 py-1.5 text-sm text-ink ring-1 ring-line transition-colors enabled:hover:bg-panel disabled:cursor-not-allowed disabled:opacity-40">
                <RotateCcw className="h-4 w-4" strokeWidth={1.7} />
                {t("Повторить")}
            </button>
        )}
        </div>
    </li>
    )
}


function ClarifyStatic({ clarify }: { clarify: ClarifyParams }) {
    return (
        <div className="mt-3 rounded-2xl bg-panel px-4 py-3">
            <p className="text-xs font-medium text-ink-2">{t("Нужно уточнить")}</p>
            <ul className="mt-2 flex flex-wrap gap-1.5">
                {clarify.items.map((item) => (
                    <li key={item.key} className="rounded-full bg-card px-3 py-1 text-[13px] text-ink ring-1 ring-line">
                        <ParamLabel label={item.title ?? t(item.label)} suffix={item.unit ? `, ${item.unitTitle ?? t(item.unit)}` : ""} glossaryKey={item.key} product={clarify.product} unit={item.unit} />
                    </li>
                ))}
            </ul>
        </div>
    );
}
