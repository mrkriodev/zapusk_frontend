import { useEffect, useRef, useState, type RefObject } from "react";
import { Check, Download, Layers, X } from "lucide-react";
import { getLang, t } from "../i18n/i18n";
import CadDownloadButton from "../cadDownload/CadDownloadButton";
import PlanDownloadNote from "../studio/PlanDownloadNote";
import AuthImage from "./AuthImage";
import { FullscreenImage } from "../components/Fullscreen";
import { seriesPath, type DesignSeries, type SeriesCandidate } from "./designSeriesApi";
import type { SeriesAction } from "./seriesActions";
import { errorStatus, useSeriesPoll } from "./seriesPoll";
import { trapTab } from "../userFiles/focusTrap";
import { baseComponents, candidateName, rejectReason, selectedNumber, seriesStatus, templateNote } from "./seriesText";

// «Серия вариантов» из ответа чата: статус серии, сравнение, карточки вариантов (превью, причина отказа,
// пометка «по шаблону», скачивание STEP тем же механизмом, что у версий). Выбор — командой в чате.

const btn = "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-60";

/** Выбор варианта: та же фраза, что пользователь написал бы в чате; false — не отправлено (чат занят) */
export type SeriesSelect = { send: (text: string) => boolean; disabled: boolean };

export default function DesignSeriesModal({ action, canDownload, onClose, select }: { action: SeriesAction; canDownload: boolean; onClose: () => void; select?: SeriesSelect }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const comparisonRef = useRef<HTMLElement>(null);
  const args = { conversationId: action.conversationId, version: action.version, seriesId: action.seriesId };
  // пока серия строится — перечитываем (без опроса — при скрытой вкладке, по итогу и после предела времени)
  const q = useSeriesPoll(args);
  const series = q.data;

  // «Выбрать»: одна отправка на окно — повторное нажатие (двойной клик) до закрытия ничего не шлёт
  const sentRef = useRef(false);
  const [sending, setSending] = useState(false);
  const pick = select && ((n: number) => {
    if (sentRef.current || select.disabled) return;
    sentRef.current = true;
    setSending(true);
    if (select.send(selectCommand(n))) { onClose(); return; }
    sentRef.current = false;
    setSending(false);
  });

  const closeFn = useRef(onClose);
  useEffect(() => { closeFn.current = onClose; });
  useEffect(() => {
    // фокус — на «Закрыть», по закрытии — обратно на кнопку в чате
    const back = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    // окно модальное: Tab не уходит на страницу под ним, фон не прокручивается
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") trapTab(e, boxRef.current);
      else if (e.key === "Escape") closeFn.current();
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; back?.focus?.(); };
  }, []);

  // «Сравнить» — сразу к картинке сравнения
  const hasComparison = Boolean(series?.comparison);
  useEffect(() => {
    if (action.kind === "comparison" && hasComparison) comparisonRef.current?.scrollIntoView({ block: "start" });
  }, [action.kind, hasComparison]);

  const status = errorStatus(q.error);
  // чужая, удалённая или неверная серия — одинаково «Не найдено», без подробностей
  const notFound = status === 404 || status === 403 || status === 422 || status === 400;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-black/35" onClick={onClose} />
      <div ref={boxRef} role="dialog" aria-modal="true" aria-labelledby="series-title" data-testid="series-modal" data-series={action.seriesId}
        className="relative flex max-h-[90vh] w-full flex-col rounded-t-3xl bg-card shadow-[0_24px_64px_rgb(0_0_0/0.18)] sm:max-w-3xl sm:rounded-3xl">
        <div className="flex items-start gap-3 border-b border-line px-5 py-4 sm:px-6">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft">
            <Layers aria-hidden="true" className="h-5 w-5 text-accent-text" strokeWidth={1.8} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="series-title" className="text-xl font-medium tracking-tight text-ink">{action.kind === "comparison" ? t("Сравнение вариантов") : t("Серия вариантов")}</h2>
            <p className="text-sm text-muted">
              {t("Версия {v}", { v: action.version })}
              {series && <> · <span data-series-status={series.status}>{t(seriesStatus(series), { ready: series.candidates.filter((c) => c.status === "ready").length, total: series.candidates.length })}</span></>}
            </p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={t("Закрыть")}
            className="rounded-full p-2 text-muted hover:bg-panel-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
          {q.isLoading && <p className="py-8 text-center text-sm text-muted">{t("Загрузка…")}</p>}
          {!series && q.isError && (notFound ? (
            <p data-series-state="not-found" className="py-8 text-center text-sm text-ink-2">{t("Не найдено")}</p>
          ) : (
            <div data-series-state="error" className="py-8 text-center text-sm text-ink-2">
              <p>{t("Не удалось загрузить серию.")}</p>
              <button type="button" onClick={() => void q.refetch()} className="mt-2 font-medium text-accent-text underline underline-offset-2 hover:no-underline">{t("Повторить")}</button>
            </div>
          ))}
          {series && q.interrupted && !q.stale && (
            <p data-series-state="interrupted" role="status" className="mb-3 rounded-xl bg-panel-2 px-3 py-2 text-sm text-ink-2">
              {t("Не удалось обновить состояние серии. Обновление приостановлено.")}{" "}
              <button type="button" onClick={q.retry} className="font-medium text-accent-text underline underline-offset-2 hover:no-underline">{t("Проверить ещё раз")}</button>
            </p>
          )}
          {series && q.stale && (
            <p data-series-state="stale" role="status" className="mb-3 rounded-xl bg-panel-2 px-3 py-2 text-sm text-ink-2">
              {t("Серия строится дольше обычного. Обновление приостановлено.")}{" "}
              <button type="button" onClick={q.retry} className="font-medium text-accent-text underline underline-offset-2 hover:no-underline">{t("Проверить ещё раз")}</button>
            </p>
          )}
          {series && <SeriesBody series={series} action={action} canDownload={canDownload} comparisonRef={comparisonRef}
            pick={pick} pickDisabled={sending || Boolean(select?.disabled)} />}
        </div>
      </div>
    </div>
  );
}

/** Фраза выбора — та, что понимает сервер (design_series.selection_number): «Сохрани вариант N» / «Save variant N» */
const selectCommand = (n: number) => (getLang() === "ru" ? `Сохрани вариант ${n}` : `Save variant ${n}`);

function SeriesBody({ series, action, canDownload, comparisonRef, pick, pickDisabled }: {
  series: DesignSeries; action: SeriesAction; canDownload: boolean; comparisonRef: RefObject<HTMLElement | null>;
  pick?: (n: number) => void; pickDisabled: boolean;
}) {
  const base = seriesPath({ conversationId: action.conversationId, version: action.version, seriesId: action.seriesId });
  const chosen = selectedNumber(series);
  const anyStep = series.candidates.some((c) => c.status === "ready" && c.files.step);
  // «Открыть серию» — сначала варианты, сравнение под ними; «Сравнить варианты» — сравнение первым и крупнее
  const compareFirst = action.kind === "comparison";
  const comparison = series.comparison && (
    <section ref={comparisonRef} data-series-comparison data-series-order={compareFirst ? "first" : "last"} aria-labelledby="series-cmp" className="scroll-mt-2">
      <h3 id="series-cmp" className="mb-2 text-sm font-medium text-ink">{t("Сравнение")}</h3>
      <FullscreenImage>
      <AuthImage path={`${base}/comparison`} alt={t("Сравнение вариантов серии")} testId="series-comparison-image"
        className={`${compareFirst ? "max-h-[70vh]" : "max-h-[50vh]"} w-full rounded-2xl object-contain ring-1 ring-line`} />
      </FullscreenImage>
    </section>
  );
  return (
    <div className="space-y-4">
      {chosen !== null && (
        <p data-series-hint="selected" className="rounded-xl bg-success-soft px-3 py-2 text-sm text-ink">{t("Выбран вариант {n}.", { n: chosen })}</p>
      )}

      {compareFirst && comparison}
      <ul className="grid items-start gap-3 sm:grid-cols-2" aria-label={t("Варианты")}>
        {series.candidates.map((c) => (
          <Candidate key={c.id} c={c} base={base} action={action} canDownload={canDownload} chosen={chosen === c.number}
            pick={chosen === null ? pick : undefined} pickDisabled={pickDisabled} />
        ))}
      </ul>
      {!compareFirst && comparison}
      {!canDownload && anyStep && <PlanDownloadNote compact purchase={{ conversationId: action.conversationId, version: action.version }} />}
    </div>
  );
}

function Candidate({ c, base, action, canDownload, chosen, pick, pickDisabled }: {
  c: SeriesCandidate; base: string; action: SeriesAction; canDownload: boolean; chosen: boolean; pick?: (n: number) => void; pickDisabled: boolean;
}) {
  // адреса файлов строим сами по id: в ответе сервера они с префиксом API (/v1/…)
  const file = (kind: string) => `${base}/candidates/${encodeURIComponent(c.id)}/files/${kind}`;
  const name = candidateName(c);
  const title = "key" in name ? t(name.key) : name.raw;
  const ready = c.status === "ready";
  const tpl = templateNote(c);
  const hasStep = ready && Boolean(c.files.step);
  return (
    <li data-candidate={c.number} data-status={c.status}
      className={`flex flex-col gap-2 rounded-2xl p-3 ring-1 ${chosen ? "bg-accent-soft ring-accent" : "bg-panel ring-line/70"}`}>
      {ready && c.files.preview && (
        <FullscreenImage>
        <AuthImage path={file("preview")} alt={t("Вариант {n}", { n: c.number })} testId="series-preview"
          className="aspect-[4/3] w-full rounded-xl object-contain" />
        </FullscreenImage>
      )}
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-sm font-medium text-ink [overflow-wrap:anywhere]">{t("Вариант {n}", { n: c.number })} · {title}</p>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${ready ? "bg-success-soft text-success" : "bg-panel-3 text-ink-2"}`}>
          {ready ? t("готов") : c.status === "rejected" ? t("отклонён") : t("строится")}
        </span>
      </div>
      {c.status === "rejected" && <p data-reject-reason className="text-xs text-ink-2">{t(rejectReason(c))}</p>}
      {tpl && (
        <p data-template-note className="text-xs text-warning">
          {t(tpl.note)}{tpl.reason ? <span className="text-muted"> · {t(tpl.reason)}</span> : null}
        </p>
      )}
      {ready && baseComponents(c) && <p data-base-components className="text-xs text-muted">{t("Часть деталей оставлена базовой из-за пересечения с корпусом")}</p>}
      {((hasStep && canDownload) || (ready && pick)) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {ready && pick && (
            <button type="button" data-series-select={c.number} disabled={pickDisabled} onClick={() => pick(c.number)}
              aria-label={t("Выбрать вариант {n}", { n: c.number })}
              className={`${btn} bg-accent-strong text-white enabled:hover:bg-accent-strong-hover disabled:cursor-not-allowed`}>
              <Check aria-hidden="true" className="h-3.5 w-3.5" />{t("Выбрать")}
            </button>
          )}
          {hasStep && canDownload && (
            <CadDownloadButton testId="series-step" ariaLabel={t("Скачать STEP варианта {n}", { n: c.number })}
              target={{ conversationId: action.conversationId, version: action.version, format: "step", path: file("step"), fileName: `variant_${c.number}_v${action.version}.step` }}
              className={`${btn} bg-card text-ink ring-1 ring-line enabled:hover:bg-panel-2`}>
              <Download aria-hidden="true" className="h-3.5 w-3.5" />STEP
            </CadDownloadButton>
          )}
        </div>
      )}
    </li>
  );
}
