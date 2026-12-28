import { Suspense, useEffect, useId, useRef, useState } from 'react';
import { lazyChunk } from '../../utils/lazyChunk';
import { useSearchParams } from 'react-router-dom';
import type { FormEvent } from 'react';
import { ArrowUp, BookOpen, ChevronDown, FileSearch, Lightbulb, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { RAG_BACKEND_TIMEOUT_S, RAG_SLOW_NOTICE_S, RAG_TIMEOUT_MS, useAskRagMutation } from '../../api/repository/RagApi';
import type { RagDomain, RagKnowledgeStatus, RagSource } from '../../types/apiTypes/RagTypes';
import { createUUID } from '../../utils/uuid';
import { getLang, t } from '../../i18n/i18n';
import SourceBadge from '../../userFiles/SourceBadge';
import MathText, { MathScope } from '../../math/MathText';
import { PAGE_SEARCH_WIDTH } from '../../components/pageLayout';
import { useRotatingPlaceholder } from './RotatingPlaceholder';
import AttachButton, { DropZone } from '../../chatFiles/AttachButton';
import { useChatUploads } from '../../chatFiles/useChatUploads';
import { phaseOf } from '../../chatFiles/progress';
import { useGetUserFileQuery } from '../../api/repository/UserFilesApi';
import { useChatAttachSupported } from '../../chatFiles/support';
import { ATTACH_POLL_MS } from '../../chatFiles/useLabAttachments';
import { noEvidenceSourcesNote } from '../../utils/noEvidenceNote';
import { CITE_TARGET, citationAnchor, pagesLabel, sourceAuthors, sourceName } from '../../knowledge/sourceInfo';
import { SourceExcerpt, SourceLinks, SourceOcrBadge } from '../../knowledge/SourceParts';

// T184: сообщение-вложение и карточка «Как я понял» — отдельный чанк
const ChatAttachment = lazyChunk(() => import('../../chatFiles/ChatAttachment'));

type ChatMessage =
  | { id: string; role: 'user'; text: string; domain: RagDomain }
  | { id: string; role: 'assistant'; text: string; status: RagKnowledgeStatus; sources: RagSource[] }
  | { id: string; role: 'error'; text: string; retry: { query: string; domain: RagDomain } }
  /** T184: файл в чате ядра — лежит в «Файлах из чатов»; прочитанные файлы сужают поиск (file_ids) */
  | { id: string; role: 'file'; fileId: string; projectId: string; name: string; size: number; ext: string };

const STORAGE_KEY = 'knowledge-chat';

// Поиск идёт по всему ядру: раздел не выбирается, на сервер уходит domain «all»
const DOMAIN: RagDomain = 'all';

// Примеры вопросов: показываются по очереди как placeholder поля поиска
const examples = [
  'Что такое коэффициент Пуассона материала?',
  'Как рассчитать прогиб консольной балки?',
  'Как определить потери давления в трубопроводе?',
];

/* Этапы ожидания: API ответа не стримит, показываем прогресс по времени */
const steps = [
  { icon: Lightbulb, label: 'Анализ вопроса', after: 0 },
  { icon: FileSearch, label: 'Поиск в ядре знаний', after: 4 },
  { icon: Sparkles, label: 'Формирование ответа', after: 15 },
];

const statusNotes: Partial<Record<RagKnowledgeStatus, string>> = {
  no_evidence: 'Подтверждение в документах ядра знаний не найдено.',
  unavailable: 'Ядро знаний сейчас недоступно, ответ без источников.',
};

function loadHistory(): ChatMessage[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ChatMessage[]) : [];
  } catch {
    return [];
  }
}

function errorText(error: unknown): string {
  const raw = error as { status?: unknown; originalStatus?: unknown } | undefined;
  // Ответ nginx (502/504 HTML) RTK отдаёт как PARSING_ERROR с originalStatus
  const status = raw?.status === 'PARSING_ERROR' && typeof raw.originalStatus === 'number' ? raw.originalStatus : raw?.status;
  if (status === 'TIMEOUT_ERROR') return t('Ответ не получен за {sec} секунд. Попробуйте ещё раз или уточните вопрос.', { sec: RAG_TIMEOUT_MS / 1000 });
  if (status === 'FETCH_ERROR') return t('Нет связи с сервером. Проверьте подключение и попробуйте ещё раз.');
  if (typeof status === 'number') {
    // T151-15: текст по коду ответа (llm_gate) и статусу, а не русский detail с бэкенда
    const detail = (error as { data?: { detail?: unknown } } | undefined)?.data?.detail;
    const code = detail && typeof detail === 'object' ? (detail as { code?: unknown }).code : undefined;
    const retry = detail && typeof detail === 'object' ? Number((detail as { retry_after_s?: unknown }).retry_after_s) : NaN;
    const sp = getLang() === 'zh' ? '' : ' ';
    const later = Number.isFinite(retry) && retry > 0 ? t('Повторите через {sec} с.', { sec: Math.round(retry) }) : t('Попробуйте ещё раз позже.');
    if (code === 'file_not_found') return t('Приложенный файл удалён из «Моих файлов». Уберите его из диалога или приложите заново.');
    if (code === 'llm_busy') return `${t('Модель сейчас занята другим запросом.')}${sp}${later}`;
    if (code === 'rag_user_busy') return t('Дождитесь ответа на предыдущий вопрос, затем задайте следующий.');
    if (code === 'rag_queue_full' || status === 429) return `${t('Очередь запросов к ядру знаний заполнена.')}${sp}${later}`;
    if (status === 502 || status === 504) return t('Сервер не успел подготовить ответ. Попробуйте ещё раз или уточните вопрос.');
    if (status === 503) return `${t('Ядро знаний временно недоступно.')}${sp}${later}`;
    return t('Сервер вернул ошибку {status}. Попробуйте ещё раз.', { status });
  }
  return t('Не удалось получить ответ. Попробуйте ещё раз.');
}

function Sources({ sources, selectedOnly = false }: { sources: RagSource[]; selectedOnly?: boolean }) {
  const scope = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <details className="group mt-3 rounded-2xl bg-panel px-4 py-3 text-sm">
      <summary className="flex cursor-pointer list-none items-center gap-2 font-medium text-ink [&::-webkit-details-marker]:hidden">
        <BookOpen className="h-4 w-4 shrink-0" strokeWidth={1.7} />
        {selectedOnly
          ? t('Найденные фрагменты ({count})', { count: sources.length })
          : t('Источники из ядра знаний ({count})', { count: sources.length })}
        <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180" strokeWidth={1.7} />
      </summary>
      <ol className="mt-3 space-y-3">
        {sources.map((source, index) => {
          const where = [sourceAuthors(source), source.chapter, source.page != null && source.origin !== 'user_file' ? pagesLabel(source.page, source.page_end) : null].filter(Boolean);
          return (
          <li key={source.chunk_id ?? index} id={citationAnchor(scope, source.citation_id ?? index + 1)} tabIndex={-1} className={`border-t border-line pt-3 first:border-t-0 first:pt-0 ${CITE_TARGET}`}>
            <p className="font-medium text-ink [overflow-wrap:anywhere]">
              <span className="mr-1.5 text-accent-text">[{source.citation_id ?? index + 1}]</span>
              {sourceName(source)} <SourceBadge source={source} /> <SourceOcrBadge source={source} />
            </p>
            {/* Автор, раздел и страница; у файла пользователя место в файле — в метке источника */}
            {where.length > 0 && (
              <p className="mt-0.5 text-xs text-muted [overflow-wrap:anywhere]">
                {where.join(' · ')}
              </p>
            )}
            <SourceLinks source={source} className="mt-0.5 text-xs text-muted" />
            <MathScope texts={[source.excerpt]}>
              <SourceExcerpt sources={sources} index={index} scope={scope} className="thin-scroll mt-1.5 max-h-40 overflow-y-auto whitespace-pre-wrap text-[13px] leading-relaxed text-ink-2" />
            </MathScope>
          </li>
          );
        })}
      </ol>
    </details>
  );
}

function Pending({ elapsed }: { elapsed: number }) {
  const current = steps.reduce((acc, step, index) => (elapsed >= step.after ? index : acc), 0);
  return (
    <div role="status" aria-live="polite" className="space-y-2.5 py-1">
      {steps.map(({ icon: Icon, label }, index) => {
        if (index > current) return null;
        const active = index === current;
        return (
          <p key={label} className={`flex items-center gap-2 text-sm ${active ? 'text-ink-2' : 'text-muted'}`}>
            <Icon className="h-4 w-4 shrink-0" strokeWidth={1.7} />
            <span className={active ? 'animate-pulse' : ''}>{t(label)}{active ? '…' : ''}</span>
          </p>
        );
      })}
      <p className="pl-6 text-xs text-subtle">{t('{sec} с', { sec: elapsed })}</p>
      {elapsed >= RAG_SLOW_NOTICE_S && (
        <p data-testid="rag-slow-notice" className="pl-6 text-xs text-ink-2">
          {t('Модель думает, ответ может занять до {min} минут', { min: Math.ceil(RAG_BACKEND_TIMEOUT_S / 60) })}
        </p>
      )}
    </div>
  );
}

/** Вложение в чате ядра: статус чтения опрашиваем раз в 2 с, пока файл в очереди или читается */
function KnowledgeFile({ message, onReady }: { message: Extract<ChatMessage, { role: 'file' }>; onReady: (fileId: string, ready: boolean) => void }) {
  const [active, setActive] = useState(true);
  const file = useGetUserFileQuery(message.fileId, { pollingInterval: active ? ATTACH_POLL_MS : 0, skipPollingIfUnfocused: false });
  const gone = (file.error as { status?: unknown } | undefined)?.status === 404;
  const phase = gone ? { kind: 'error' as const, code: 'file_not_found' } : file.data ? phaseOf(file.data.id, file.data.progress, file.data.error_code) : { kind: 'checking' as const };
  const nowActive = !gone && (phase.kind === 'checking' || phase.kind === 'reading');
  if (nowActive !== active) setActive(nowActive);
  const ready = phase.kind === 'ready';
  useEffect(() => { onReady(message.fileId, ready); }, [message.fileId, ready, onReady]);
  return (
    <ul className="list-none">
      <Suspense fallback={null}>
        <ChatAttachment name={message.name} size={message.size} ext={message.ext} fileId={message.fileId} projectId={message.projectId} phase={phase} />
      </Suspense>
    </ul>
  );
}

export default function KnowledgeChat() {
  const [messages, setMessages] = useState<ChatMessage[]>(loadHistory);
  const [question, setQuestion] = useState('');
  const [focused, setFocused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [askRag, { isLoading }] = useAskRagMutation();
  const listRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef<{ abort: () => void } | null>(null);

  useEffect(() => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
  }, [messages]);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' });
  }, [messages, isLoading]);

  useEffect(() => {
    if (!isLoading) return;
    const started = Date.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => {
      window.clearInterval(timer);
      setElapsed(0);
    };
  }, [isLoading]);

  // Уход со страницы отменяет ожидающий запрос
  useEffect(() => () => requestRef.current?.abort(), []);

  // T184: прочитанные вложения — по ним и ищем ответ; без вложений — всё ядро, как раньше
  const [readyFiles, setReadyFiles] = useState<string[]>([]);
  const onFileReady = useRef((fileId: string, ready: boolean) => {
    setReadyFiles((prev) => (ready ? (prev.includes(fileId) ? prev : [...prev, fileId]) : prev.filter((id) => id !== fileId)));
  }).current;
  const attachOn = useChatAttachSupported();
  const uploads = useChatUploads({
    target: {},
    enabled: attachOn,
    onUploaded: (result) => {
      setMessages((prev) => [...prev, { id: createUUID(), role: 'file', fileId: result.id, projectId: result.project_id, name: result.name, size: result.size, ext: result.ext }]);
    },
  });
  const fileIds = readyFiles.filter((id) => messages.some((m) => m.role === 'file' && m.fileId === id)).slice(-20);

  const send = async (text: string, askDomain: RagDomain, withUserMessage = true) => {
    const query = text.trim();
    if (!query || isLoading) return;
    setQuestion('');
    setMessages((prev) => [
      ...prev.filter((message) => message.role !== 'error'),
      ...(withUserMessage ? [{ id: createUUID(), role: 'user' as const, text: query, domain: askDomain }] : []),
    ]);

    const request = askRag({ query, domain: askDomain, ...(fileIds.length ? { file_ids: fileIds } : {}) });
    requestRef.current = request;
    try {
      const data = await request.unwrap();
      setMessages((prev) => [
        ...prev,
        { id: createUUID(), role: 'assistant', text: data.answer, status: data.knowledge_status, sources: data.sources ?? [] },
      ]);
    } catch (error) {
      if ((error as { name?: string } | undefined)?.name === 'AbortError') return;
      setMessages((prev) => [...prev, { id: createUUID(), role: 'error', text: errorText(error), retry: { query, domain: askDomain } }]);
    } finally {
      if (requestRef.current === request) requestRef.current = null;
    }
  };

  // Переход из подсказки параметра в Лаборатории: /knowledge?ask=<вопрос> сразу задаёт вопрос (T76)
  const [searchParams, setSearchParams] = useSearchParams();
  const asked = useRef<string | null>(null);
  const askParam = searchParams.get('ask');
  useEffect(() => {
    const query = askParam?.trim();
    if (!query || asked.current === query) return;
    asked.current = query;
    setSearchParams((params) => { params.delete('ask'); return params; }, { replace: true });
    void send(query, DOMAIN);
    // send читает только актуальное состояние запроса; повторять по его изменению не нужно
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askParam]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void send(question, DOMAIN);
  };

  const clear = () => {
    requestRef.current?.abort();
    setMessages([]);
  };

  const hasChat = messages.length > 0 || isLoading || uploads.uploads.length > 0;
  const placeholder = useRotatingPlaceholder(examples.map((item) => t(item)), focused || question.length > 0);

  return (
    <DropZone onFiles={uploads.start} disabled={!attachOn} className="mx-auto mt-10 max-w-[800px] text-left">
      {hasChat ? (
        <div className="relative">
          <div ref={listRef} className="thin-scroll max-h-[min(440px,55vh)] min-h-[200px] space-y-5 overflow-y-auto pb-2 pr-2">
            <MathScope texts={messages.map((message) => (message.role === 'assistant' ? message.text : null))}>
            {messages.map((message) => {
              if (message.role === 'user') {
                return (
                  <div key={message.id} className="flex flex-col items-end">
                    <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-panel px-4 py-3 text-[15px] leading-relaxed text-ink sm:max-w-[65%]">{message.text}</p>
                  </div>
                );
              }
              if (message.role === 'file') {
                return <KnowledgeFile key={message.id} message={message} onReady={onFileReady} />;
              }
              if (message.role === 'error') {
                return (
                  <div key={message.id} role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-danger/5 px-4 py-3 text-sm text-danger">
                    <span className="min-w-0 flex-1">{message.text}</span>
                    <button
                      type="button"
                      onClick={() => void send(message.retry.query, message.retry.domain, false)}
                      className="flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-[13px] font-medium text-ink ring-1 ring-line transition-colors hover:bg-panel"
                    >
                      <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.8} />
                      {t('Повторить')}
                    </button>
                  </div>
                );
              }
              // no_evidence с фрагментами (бэкенд #282: SELECTED_ONLY_ANSWER): фрагменты найдены, ответа со ссылками нет
              const selectedOnly = message.status === 'no_evidence' && message.sources.length > 0;
              // Текст ответа сам объясняет, что ниже фрагменты, — пометку не дублируем (noEvidenceSourcesNote)
              const note = selectedOnly ? noEvidenceSourcesNote(message.text) : statusNotes[message.status];
              return (
                <div key={message.id} className="max-w-full sm:max-w-[85%]">
                  <MathText text={message.text} className="whitespace-pre-wrap text-[15px] leading-relaxed text-ink" />
                  {note && <p data-testid="knowledge-note" className="mt-2 text-xs text-muted">{t(note)}</p>}
                  {message.sources.length > 0 && <Sources sources={message.sources} selectedOnly={selectedOnly} />}
                </div>
              );
            })}
            </MathScope>
            {uploads.uploads.length > 0 && (
              <ul className="list-none">
                {uploads.uploads.map((upload) => (
                  <Suspense key={upload.uid} fallback={null}>
                    <ChatAttachment name={upload.name} size={upload.size} limit={uploads.limit} errorMessage={upload.message}
                      phase={upload.state === 'error' ? { kind: 'error', code: upload.code ?? 'network' } : upload.state === 'checking' ? { kind: 'checking' }
                        : { kind: 'uploading', percent: upload.size ? Math.min(99, Math.floor((upload.loaded / upload.size) * 100)) : 0 }}
                      onRetry={() => uploads.retry(upload.uid)} onDismiss={() => uploads.dismiss(upload.uid)} />
                  </Suspense>
                ))}
              </ul>
            )}
            {isLoading && <Pending elapsed={elapsed} />}
          </div>
          <div className="mt-2 flex justify-end">
            <button type="button" onClick={clear} className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs text-muted transition-colors hover:bg-panel hover:text-ink">
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.7} />
              {t('Очистить диалог')}
            </button>
          </div>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className={`${PAGE_SEARCH_WIDTH} mt-6 flex items-center gap-1 rounded-full bg-card py-1.5 ${attachOn ? 'pl-1.5' : 'pl-5'} pr-1.5 ring-1 ring-line focus-within:ring-accent`}>
        {attachOn && <AttachButton accept={uploads.accept} onFiles={uploads.start} limit={uploads.limit} />}
        <div className={`relative min-w-0 flex-1 ${attachOn ? 'pl-1' : ''}`}>
          {/* Пример вопроса — свой слой над полем: у ::placeholder нет плавного перехода. Сам placeholder тот же текст, но прозрачный */}
          {!question && (
            <span aria-hidden="true" data-placeholder
              className={`pointer-events-none absolute inset-y-0 left-0 right-0 flex items-center truncate text-[15px] text-subtle transition-opacity duration-300 motion-reduce:transition-none ${placeholder.visible ? 'opacity-100' : 'opacity-0'}`}>
              <span className="truncate">{placeholder.text}</span>
            </span>
          )}
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder={placeholder.text}
            aria-label={t('Поиск по ядру знаний')}
            className="relative w-full bg-transparent py-1.5 text-[15px] text-ink outline-none placeholder:text-transparent"
          />
        </div>
        <button type="submit" disabled={!question.trim() || isLoading} aria-label={t("Спросить")} className="ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-strong text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active disabled:bg-panel-3 disabled:text-muted">
          <ArrowUp className="h-[18px] w-[18px]" strokeWidth={2} />
        </button>
      </form>
      {fileIds.length > 0 && (
        <p data-file-scope={fileIds.length} className={`${PAGE_SEARCH_WIDTH} mt-2 text-center text-xs text-muted`}>
          {t('Отвечаю по приложенным файлам: {n}', { n: fileIds.length })}
        </p>
      )}
    </DropZone>
  );
}
