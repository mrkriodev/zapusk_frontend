import { Suspense, useId, useMemo, useState } from "react";
import { lazyChunk } from "../utils/lazyChunk";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, Box, CheckCircle2, FileText, FlaskConical, FolderOpen, Loader2, RotateCcw, X } from "lucide-react";
import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { ConfirmRow } from "../pages/Home/Creating/components/chat/ConfirmCard";
import { useGetUserFileDocumentQuery, useSendFileToLabMutation } from "../api/repository/UserFilesApi";
import { glossaryEntry, useParamGlossary } from "../glossary/paramGlossary";
import { t } from "../i18n/i18n";
import type { ConfirmCardField } from "../types/apiTypes/DialogTypes";
import type { LabTransfer } from "../types/apiTypes/UserFilesTypes";
import { GeometrySummary } from "../userFiles/FileCard";
import { collect, httpStatus, type DocItem } from "../userFiles/docItems";
import { FoldedValues } from "../userFiles/FoldedValues";
import { refText } from "../userFiles/refText";
import { DocRemarks } from "../userFiles/DocRemarks";
import { CaeModelCard } from "../userFiles/CaeModelCard";
import { KompasModelCard } from "../userFiles/KompasModelCard";
import { formatSize, percent, toLabErrorText } from "../userFiles/texts";
import { attachErrorText, isActive, phaseBar, phaseLabel, type AttachPhase } from "./progress";

const UserFileStudio = lazyChunk(() => import("./UserFileStudio"));

/** 3D-файлы, которые открываются в Студии по облегчённой сетке (GET /user-files/{id}/preview-mesh) */
const STUDIO_EXTS = new Set([".step", ".stp", ".stl", ".obj", ".3mf"]);

/** Сколько строк карточки показываем сразу; остальное — по кнопке (на 390 px карточка не уходит в бесконечность) */
const FIRST_ROWS = 8;

const RETRYABLE = new Set(["network", "aborted", "http_429", "http_500", "http_502", "http_503", "http_504"]);

type Props = {
  name: string;
  size: number;
  ext?: string;
  phase: AttachPhase;
  /** Есть, когда сервер уже принял файл */
  fileId?: string | null;
  projectId?: string | null;
  /** Диалог Лаборатории: «Применить к объекту» переносит отмеченные значения в его черновик */
  conversationId?: string | null;
  draftRevision?: number;
  limit?: number | null;
  errorMessage?: string | null;
  onRetry?: () => void;
  onDismiss?: () => void;
  onApplied?: (result: LabTransfer) => void;
};

/** Сообщение-вложение в чате (T184): имя, размер, статус с полосой прогресса; прочитан — карточка «Как я понял» */
export default function ChatAttachment(props: Props) {
  const { name, size, phase, fileId, errorMessage, onRetry, onDismiss, limit } = props;
  const active = isActive(phase);
  const label = phaseLabel(phase);
  const error = phase.kind === "error" ? attachErrorText(phase.code, limit, errorMessage) : null;
  const canRetry = phase.kind === "error" && onRetry && (RETRYABLE.has(phase.code) || /^http_5/.test(phase.code));
  return (
    <li data-attachment={fileId ?? ""} data-phase={phase.kind} className="mb-4 flex w-full min-w-0 flex-col items-end gap-2">
      <div className="w-full max-w-[85%] min-w-0 rounded-2xl bg-panel px-4 py-3 text-ink sm:max-w-[75%]">
        <div className="flex min-w-0 items-start gap-2.5">
          <FileText aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-ink-2" strokeWidth={1.7} />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-medium leading-snug [overflow-wrap:anywhere]">{name}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
              <span>{formatSize(size)}</span>
              <span role="status" aria-live="polite" data-attach-status className={`inline-flex items-center gap-1 ${phase.kind === "error" ? "text-danger" : phase.kind === "ready" ? "text-success" : "text-ink-2"}`}>
                {active && <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin motion-reduce:animate-none" />}
                {phase.kind === "ready" && <CheckCircle2 aria-hidden="true" className="h-3 w-3" />}
                {phase.kind === "error" && <AlertTriangle aria-hidden="true" className="h-3 w-3" />}
                {label}
              </span>
            </p>
          </div>
          {onDismiss && (phase.kind === "uploading" || phase.kind === "error") && (
            <button type="button" onClick={onDismiss} aria-label={phase.kind === "uploading" ? t("Отменить загрузку") : t("Убрать")}
              className="-mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted hover:bg-panel-2 hover:text-ink">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        {active && (
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-panel-3" aria-hidden="true">
            <div data-attach-bar={phaseBar(phase)} className={`h-full rounded-full bg-accent-strong transition-[width] duration-500 ${phase.kind === "checking" ? "w-1/3 animate-pulse" : ""}`}
              style={phase.kind === "checking" ? undefined : { width: `${phaseBar(phase)}%` }} />
          </div>
        )}
        {error && (
          <p role="alert" data-attach-error={phase.kind === "error" ? phase.code : ""} className="mt-2 text-[13px] leading-snug text-danger">
            {error}
            {canRetry && (
              <button type="button" onClick={onRetry} className="ml-2 inline-flex items-center gap-1 rounded-full bg-card px-3 py-1 text-[13px] font-medium text-ink ring-1 ring-danger/30 hover:bg-danger/10">
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.8} />{t("Повторить")}
              </button>
            )}
          </p>
        )}
      </div>
      {phase.kind === "ready" && fileId && <Understood {...props} fileId={fileId} />}
    </li>
  );
}

type ApplyState = { kind: "idle" } | { kind: "done"; applied: number; skipped: number; revision?: number } | { kind: "error"; text: string };

function Understood({ fileId, projectId, conversationId, ext, name, draftRevision, onApplied }: Props & { fileId: string }) {
  const navigate = useNavigate();
  const titleId = useId();
  const doc = useGetUserFileDocumentQuery(fileId);
  const glossary = useParamGlossary();
  const [toLab, toLabState] = useSendFileToLabMutation();
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [all, setAll] = useState(false);
  const [foldedOpen, setFoldedOpen] = useState(false);
  const [studio, setStudio] = useState(false);
  const [apply, setApply] = useState<ApplyState>({ kind: "idle" });

  const labelOf = (key: string | null, raw: string) => (key && glossaryEntry(glossary, key, null, false)?.label) || raw;
  const items = useMemo(() => (doc.data ? collect(doc.data, labelOf) : []), [doc.data, glossary]); // eslint-disable-line react-hooks/exhaustive-deps
  // Уверенно прочитанные отмечены, низкая уверенность — по умолчанию нет (ТЗ 12.11.N).
  // Свёрнутые (card=folded, T194) не отмечены: скрытое значение не уходит в Лабораторию без проверки.
  const picked = useMemo(() => Object.fromEntries(items.map((item) => [item.id, overrides[item.id] ?? (!item.needsConfirm && !item.folded)])), [items, overrides]);

  if (doc.isLoading) return <p className="w-full px-1 text-sm text-muted">{t("Загружаем прочитанное…")}</p>;
  if (doc.isError || !doc.data) {
    const notReady = (doc.error as FetchBaseQueryError | undefined)?.status === 409;
    return <p role="alert" className="w-full px-1 text-sm text-danger">{notReady ? t("Файл ещё читается") : t("Не удалось загрузить прочитанное")}</p>;
  }
  const data = doc.data;
  const chosen = items.filter((item) => picked[item.id]);
  const applicable = chosen.filter((item) => item.key);
  const main = items.filter((item) => !item.folded);
  const folded = items.filter((item) => item.folded);
  // «сверить с чертежом» (item.check, напр. обозначение со скана без дообученной модели) — не низкая уверенность, считаем отдельно
  const low = main.filter((item) => item.needsConfirm && !item.check);
  const toCheck = main.filter((item) => item.needsConfirm && item.check);
  const shown = all ? main : main.slice(0, FIRST_ROWS);
  const canApply = Boolean(conversationId) && items.some((item) => item.key);
  // Модель КОМПАС читается без геометрии — открывать в Студии нечего
  const has3d = !data.model3d && (Boolean(ext && STUDIO_EXTS.has(ext.toLowerCase())) || data.kind === "model3d");

  const onApply = async () => {
    if (!conversationId) return;
    setApply({ kind: "idle" });
    try {
      const result = await toLab({ id: fileId, conversation_id: conversationId, value_ids: chosen.map((item) => item.id),
        ...(draftRevision != null ? { expected_draft_revision: draftRevision } : {}) }).unwrap();
      setApply({ kind: "done", applied: result.applied.length, skipped: result.skipped.length, revision: result.draft_revision });
      onApplied?.(result);
    } catch (e) {
      const detail = (e as { data?: { detail?: { code?: string; message?: string; skipped?: { reason?: string }[] } } })?.data?.detail;
      const code = typeof detail === "object" ? detail?.code : undefined;
      const text = code === "draft_conflict" ? t("Объект изменился, пока вы смотрели карточку. Нажмите «Применить» ещё раз")
        : code === "generation_active" ? t("Идёт генерация модели — примените значения, когда она закончится")
          : code === "not_ready" ? t("Файл ещё читается")
            : toLabErrorText(typeof detail === "object" ? detail : undefined, httpStatus(e));
      setApply({ kind: "error", text });
    }
  };

  const kindLabel: Record<string, string> = {
    model3d: "3D-модель", drawing: "Чертёж", note: "Записка", table: "Таблица", fields: "Поля расчёта", mesh: "Расчётная модель",
  };
  const row = (item: DocItem) => {
    const lowNow = item.needsConfirm && !picked[item.id];
    const field: ConfirmCardField = {
      key: item.id, label: item.label, value: item.display, unit: item.unit, si_value: null, si_unit: null,
      display: item.display, source_text: null, origin: null, level: item.needsConfirm ? "atypical" : "ok",
      message: lowNow ? item.check ?? t("Низкая уверенность — проверьте по файлу") : null, glossary_key: item.key,
    };
    const where = refText(item.ref);
    return (
      <ConfirmRow key={item.id} field={field}
        note={<span data-ref>{where ? `${where} · ` : ""}<span data-confidence={item.confidence}>{t("уверенность {p}", { p: percent(item.confidence) })}</span>{item.needsConfirm && !item.check ? <> · <span data-low className="font-medium text-warning">{t("низкая")}</span></> : null}</span>}>
        <label className="mt-1 flex cursor-pointer items-center gap-2 text-xs text-ink-2">
          <input type="checkbox" data-value={item.id} checked={Boolean(picked[item.id])} disabled={toLabState.isLoading}
            onChange={(event) => setOverrides((prev) => ({ ...prev, [item.id]: event.target.checked }))}
            className="h-4 w-4 shrink-0 accent-[var(--color-accent-strong)]" />
          {item.needsConfirm ? t("Проверил, значение верно") : t("Применить это значение")}
        </label>
      </ConfirmRow>
    );
  };
  const btn = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50";

  return (
    <section role="group" aria-labelledby={titleId} data-understood={fileId} className="w-full min-w-0 rounded-2xl bg-card p-4 text-ink shadow-[0_8px_28px_rgb(0_0_0/0.08)] ring-1 ring-line">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 id={titleId} className="text-[15px] font-medium leading-snug">{t("Как я понял")}</h3>
        <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent-text" data-source-origin="user_file">
          <FileText aria-hidden="true" className="h-3 w-3" strokeWidth={2} />{t("ваш файл")}
        </span>
      </div>
      <p className="mt-1 text-[13px] text-ink-2" data-doc-kind={data.kind}>
        {t(kindLabel[data.kind] ?? "Документ")} · <span className="[overflow-wrap:anywhere]">{name}</span>
      </p>
      <DocRemarks doc={data} limit={3} />
      <GeometrySummary doc={data} />
      {data.model3d ? <KompasModelCard model={data.model3d} /> : data.kind === "mesh" ? <CaeModelCard doc={data} /> : items.length === 0 ? (
        <p className="mt-3 text-sm text-muted">{t("Числовых значений в файле не нашлось. Спросите о нём в чате — отвечу по тексту файла.")}</p>
      ) : (
        main.length > 0 && <ul className="mt-3 grid grid-cols-1 gap-1 sm:grid-cols-2 sm:gap-x-2">{shown.map(row)}</ul>
      )}
      {main.length > FIRST_ROWS && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 text-sm text-accent-text underline-offset-2 hover:underline">
          {all ? t("Свернуть") : t("Показать все значения ({n})", { n: main.length })}
        </button>
      )}
      <FoldedValues items={folded} open={foldedOpen} onToggle={() => setFoldedOpen((v) => !v)} row={row} />
      {low.length > 0 && (
        <p data-low-count={low.length} className="mt-2 flex items-start gap-2 text-[13px] text-warning">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          {t("С низкой уверенностью: {n}. Они не отмечены — отметьте, если проверили по файлу.", { n: low.length })}
        </p>
      )}
      {toCheck.length > 0 && (
        <p data-check-count={toCheck.length} className="mt-2 flex items-start gap-2 text-[13px] text-warning">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          {t("Нужно сверить с чертежом: {n}. Они не отмечены — отметьте, если сверили.", { n: toCheck.length })}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {canApply && (
          <button type="button" data-apply onClick={() => void onApply()} disabled={toLabState.isLoading || applicable.length === 0}
            className={`${btn} bg-accent-strong text-white enabled:hover:bg-accent-strong-hover`}>
            <FlaskConical aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />
            {toLabState.isLoading ? t("Применяем…") : t("Применить к объекту ({n})", { n: applicable.length })}
          </button>
        )}
        {has3d && (
          <button type="button" data-open-studio onClick={() => setStudio(true)} className={`${btn} bg-panel-2 text-ink ring-1 ring-line hover:bg-panel-3`}>
            <Box aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />{t("Открыть в Студии")}
          </button>
        )}
        <button type="button" data-open-files
          onClick={() => navigate(`/account/knowledge?${new URLSearchParams({ ...(projectId ? { project: projectId } : {}), file: fileId })}`)}
          className={`${btn} bg-panel-2 text-ink ring-1 ring-line hover:bg-panel-3`}>
          <FolderOpen aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />{t("Открыть в Моих файлах")}
        </button>
      </div>
      {canApply && applicable.length === 0 && apply.kind === "idle" && (
        <p className="mt-2 text-[13px] text-muted">{t("Отметьте значения с полем Лаборатории, чтобы применить их к объекту")}</p>
      )}
      {apply.kind === "done" && (
        <p role="status" data-applied={apply.applied} data-revision={apply.revision ?? ""} className="mt-2 text-[13px] text-success">
          {apply.revision != null
            ? t("Применено значений: {n}. Ревизия объекта — {r}", { n: apply.applied, r: apply.revision })
            : t("Применено значений: {n}", { n: apply.applied })}
          {apply.skipped > 0 ? ` · ${t("не подошли полям: {n}", { n: apply.skipped })}` : ""}
        </p>
      )}
      {apply.kind === "error" && <p role="alert" className="mt-2 text-[13px] text-danger">{apply.text}</p>}
      {studio && <Suspense fallback={null}><UserFileStudio fileId={fileId} title={name} onClose={() => setStudio(false)} /></Suspense>}
    </section>
  );
}
