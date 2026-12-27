import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { AlertTriangle, Box, CheckCircle2, ChevronDown, ClipboardList, Clock, DraftingCompass, FileText, ImageIcon, Loader2, Paperclip, RotateCw, Table2, Trash2, X, Grid3x3 } from "lucide-react";
import { t } from "../i18n/i18n";
import { useDeleteUserFileMutation } from "../api/repository/UserFilesApi";
import type { DuplicateRef, FileInUse, UserFile } from "../types/apiTypes/UserFilesTypes";
import FileCard from "./FileCard";
import { useNearScreen, useThumbnailUrl } from "./fileBlob";
import { CAE_FILES, isPropertiesOnly, isScanImage, KOMPAS_MODELS, PARASOLID_FILES } from "./formats";
import type { Upload } from "./uploads";
import { trapTab } from "./focusTrap";
import { errorText, formatDate, formatSize, STATUS_LABEL } from "./texts";

// Общие части «Моих файлов» и вкладки «Файлы» проекта: строка файла с карточкой «Как я понял»,
// окно удаления и ход загрузки. Очередь загрузки и лимиты — в ./uploads.


const STATUS_TONE: Record<UserFile["status"], string> = {
  queued: "bg-panel-2 text-ink-2 ring-line",
  reading: "bg-accent-soft text-accent-text ring-accent/30",
  ready: "bg-success-soft text-ink ring-success/40",
  partial: "bg-warning-soft text-warning ring-warning/40",
  error: "bg-danger-soft text-danger ring-danger/40",
};

export function StatusIcon({ status }: { status: UserFile["status"] }) {
  const cls = "h-3.5 w-3.5 shrink-0";
  if (status === "reading") return <Loader2 aria-hidden="true" className={`${cls} animate-spin`} />;
  if (status === "queued") return <Clock aria-hidden="true" className={cls} />;
  if (status === "ready") return <CheckCircle2 aria-hidden="true" className={cls} />;
  return <AlertTriangle aria-hidden="true" className={cls} />;
}

export function KindIcon({ file }: { file: UserFile }) {
  const cls = "h-5 w-5";
  if (file.kind === "model3d" || [".step", ".stp", ".stl", ".3mf", ".obj", ".igs", ".iges", ...KOMPAS_MODELS, ...PARASOLID_FILES, ".prt", ".sldprt", ".sldasm"].includes(file.ext)) return <Box aria-hidden="true" className={cls} strokeWidth={1.6} />;
  if (file.kind === "mesh" || (CAE_FILES as readonly string[]).includes(file.ext)) return <Grid3x3 aria-hidden="true" className={cls} strokeWidth={1.6} data-kind-mesh />;
  if (file.kind === "table" || [".xlsx", ".csv"].includes(file.ext)) return <Table2 aria-hidden="true" className={cls} strokeWidth={1.6} />;
  if (file.kind === "image" || isScanImage(file.ext)) return <ImageIcon aria-hidden="true" className={cls} strokeWidth={1.6} />;
  return <FileText aria-hidden="true" className={cls} strokeWidth={1.6} />;
}

/** Значок строки: картинка из файла САПР, а пока её нет или она не загрузилась — значок формата */
export function FileIcon({ file }: { file: UserFile }) {
  const [ref, near] = useNearScreen();
  const { url } = useThumbnailUrl(file, near);
  return (
    <span ref={ref} className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-panel-2 text-ink-2">
      {url ? <img src={url} alt="" data-file-thumbnail className="h-full w-full bg-white object-contain" /> : <KindIcon file={file} />}
    </span>
  );
}

// Окно дубля нужно редко (USER_FILES_DEDUP, тот же файл второй раз) — отдельным чанком
const DuplicateFileDialog = lazy(() => import("./DuplicateFileDialog"));

/** Ход загрузки по каждому файлу: процент и отмена; ошибка — текстом, скрывается крестиком */
export function UploadList({ uploads, onHide, className = "mt-3 space-y-2", notes = false, onOpenFile }: {
  uploads: Upload[]; onHide: (uid: string) => void; className?: string; notes?: boolean;
  /** «Открыть» в окне дубля; без него — переход в «Мои файлы» к найденному файлу */
  onOpenFile?: (ref: DuplicateRef) => void;
}) {
  if (!uploads.length) return null;
  // Дубли спрашиваем по одному: окно — для первого, остальные ждут в списке
  const dup = uploads.find((u): u is Upload & { duplicate: DuplicateRef } => u.state === "duplicate" && Boolean(u.duplicate));
  return (
    <>
    {dup && (
      <Suspense fallback={null}>
        <DuplicateFileDialog key={dup.uid} upload={dup} onOpen={onOpenFile} onCancel={() => onHide(dup.uid)} />
      </Suspense>
    )}
    <ul className={className} aria-label={t("Загрузки")}>
    {uploads.map((u) => {
      const pct = u.size ? Math.round((u.loaded / u.size) * 100) : 0;
      // «В очереди» — ждёт, пока уйдут другие файлы; «Проверка…» — все байты на сервере, он проверяет файл
      const phase = u.state === "uploading" ? u.phase ?? "sending" : undefined;
      const label = phase === "queued" ? t("В очереди") : phase === "checking" ? t("Проверка…") : `${pct} %`;
      return (
        <li key={u.uid} data-upload={u.state} data-upload-phase={phase} className={`rounded-2xl px-4 py-3 text-sm ring-1 ${u.state === "error" ? "bg-danger-soft ring-danger/40" : "bg-panel ring-line/70"}`}>
          <div className="flex items-center gap-3">
            <span className="min-w-0 flex-1 font-medium text-ink [overflow-wrap:anywhere]">{u.name}
              {notes && u.note && <span data-upload-note className="ml-2 text-xs font-normal text-muted">{u.note}</span>}</span>
            <span data-upload-label className="shrink-0 text-xs text-muted">{u.state === "uploading" ? label : formatSize(u.size)}</span>
            <button type="button" aria-label={u.state === "uploading" ? t("Отменить загрузку") : t("Скрыть")}
              onClick={() => (u.state === "uploading" ? u.abort?.() : onHide(u.uid))}
              className="-m-1 shrink-0 rounded-full p-1 text-muted hover:bg-panel-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
          {u.state === "uploading" ? (
            <div role="progressbar" aria-label={t("Загрузка «{name}»", { name: u.name })} aria-valuemin={0} aria-valuemax={100}
              aria-valuenow={phase === "sending" ? pct : undefined} aria-valuetext={phase === "sending" ? undefined : label}
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-panel-3">
              <div className={`h-full rounded-full transition-[width] ${phase === "checking" ? "animate-pulse bg-accent-strong/70" : "bg-accent-strong"}`}
                style={{ width: phase === "queued" ? "0%" : phase === "checking" ? "100%" : `${pct}%` }} />
            </div>
          ) : u.state === "duplicate" ? (
            <p data-upload-duplicate className="mt-1 text-xs text-muted">{u.duplicate ? t("Такой файл уже есть — «{name}»", { name: u.duplicate.name }) : t("Такой файл уже есть")}</p>
          ) : <p role="alert" className="mt-1 text-xs text-danger">{u.error}</p>}
        </li>
      );
    })}
    </ul>
    </>
  );
}

/** Куда поставить фокус после удаления: соседи строки запоминаем при открытии окна — строка может исчезнуть
 *  вместе с окном (карточка задачи убирает её сразу) или позже, после обновления списка */
function focusAfterDelete(back: HTMLElement) {
  const row = back.closest("li");
  const scope = back.closest("section") ?? back.closest("main");
  const attr = back.getAttributeNames().find((a) => a.startsWith("data-"));
  const neighbours = row ? [row.nextElementSibling, row.previousElementSibling] : [];
  return () => {
    const started = Date.now();
    const pick = (): HTMLElement | null => {
      for (const n of neighbours) {
        if (!(n instanceof HTMLElement) || !n.isConnected) continue;
        const el = (attr && n.querySelector<HTMLElement>(`[${attr}]`)) || n.querySelector<HTMLElement>("button:not([disabled]), a[href]");
        if (el) return el;
      }
      const all = scope?.isConnected ? Array.from(scope.querySelectorAll<HTMLElement>("button:not([disabled])")) : [];
      return all.find((el) => !row?.contains(el)) ?? null;
    };
    const step = () => {
      const free = !document.activeElement || document.activeElement === document.body;
      if (!free) return;
      if (back.isConnected && (!row || row.isConnected) && Date.now() - started < 3000) return void requestAnimationFrame(step);
      if (back.isConnected) return back.focus();
      pick()?.focus();
    };
    // Окно к этому моменту ещё может быть в DOM — начинаем со следующего кадра
    requestAnimationFrame(step);
  };
}

export function DeleteFileModal({ file, title, text, onCancel, onDone }: { file: UserFile; title?: string; text?: string; onCancel: () => void; onDone: () => void }) {
  const [remove, state] = useDeleteUserFileMutation();
  const [error, setError] = useState<string | null>(null);
  // 409 file_in_use (USER_FILES_DEDUP): файл прикреплён другими участниками; владелец может удалить с их привязками
  const [inUse, setInUse] = useState<FileInUse | null>(null);
  const busy = state.isLoading;
  const confirm = async () => {
    setError(null);
    try {
      await remove(inUse?.can_force ? { id: file.id, force: true } : file.id).unwrap();
      deleted.current = true;
      onDone();
    } catch (e) {
      const err = e as FetchBaseQueryError;
      if (err.status === 404) {
        deleted.current = true;
        return onDone();
      }
      const detail = (err.data as { detail?: FileInUse & { code?: string } } | undefined)?.detail;
      const code = detail?.code;
      if (err.status === 409 && code === "file_in_use" && detail && !inUse) return setInUse(detail);
      setError(code === "file_busy" || code === "forbidden" || code === "project_archived" ? errorText(code === "forbidden" ? "delete_forbidden" : code) : t("Не удалось удалить файл. Попробуйте ещё раз."));
    }
  };
  const boxRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const deleted = useRef(false);
  // Фокус по умолчанию — на «Отмена» (Enter не удаляет сразу); после отмены — обратно на кнопку, с которой открыли,
  // после удаления — на соседний файл или первую кнопку раздела, а не на <body>
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    const afterDelete = back ? focusAfterDelete(back) : null;
    cancelRef.current?.focus();
    return () => {
      if (!deleted.current) return void (back?.isConnected && back.focus());
      afterDelete?.();
    };
  }, []);
  useEffect(() => {
    // В фазе перехвата: Esc закрывает только это окно, а не карточку задачи под ним; Tab не уходит из окна
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Tab") return trapTab(event, boxRef.current);
      if (event.key !== "Escape") return;
      event.stopPropagation();
      if (!busy) onCancel();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [busy, onCancel]);
  // В <body>: у <main> задан container-type, внутри него fixed-окно оказывается под шапкой на телефоне
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/35" onClick={busy ? undefined : onCancel} />
      <div ref={boxRef} role="alertdialog" aria-modal="true" aria-labelledby="delete-file-title" aria-describedby="delete-file-text" className="relative w-full max-w-sm rounded-3xl bg-card p-6 shadow-[0_24px_64px_rgb(0_0_0/0.18)]">
        <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-danger-soft"><Trash2 className="h-5 w-5 text-danger" strokeWidth={1.8} /></div>
        <h2 id="delete-file-title" className="mb-2 text-xl font-medium tracking-tight text-ink">{title ?? t("Удалить файл?")}</h2>
        <p id="delete-file-text" className="mb-6 text-sm leading-relaxed text-muted [overflow-wrap:anywhere]">
          {text ?? t("Файл «{name}» будет удалён безвозвратно. Удалятся и фрагменты из поиска, и подтверждённые значения.", { name: file.name })}
        </p>
        {inUse && <FileInUseNote inUse={inUse} />}
        {error && <p role="alert" data-delete-error className="-mt-3 mb-4 text-sm text-danger">{error}</p>}
        <div className={inUse ? "flex flex-col-reverse gap-2 sm:flex-row" : "flex gap-2"}>
          <button ref={cancelRef} type="button" data-cancel-delete onClick={onCancel} disabled={busy} className="flex-1 rounded-full bg-panel-2 py-3 text-sm font-medium text-ink transition-colors hover:bg-panel-3 disabled:opacity-60">{t("Отмена")}</button>
          {(!inUse || inUse.can_force) && <button type="button" data-confirm-delete data-force={inUse ? "" : undefined} onClick={confirm} disabled={busy} className="flex-1 rounded-full bg-danger-strong py-3 text-sm font-medium text-white transition-colors enabled:hover:bg-danger-strong-hover enabled:active:bg-danger-strong-active disabled:opacity-60">
            {busy ? t("Удаление…") : inUse ? t("Удалить с привязками") : t("Удалить")}
          </button>}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Кто ещё пользуется файлом: число задач и диалогов других участников, задачи — по номерам (диалоги — только числом) */
function FileInUseNote({ inUse }: { inUse: FileInUse }) {
  const tasks = inUse.links?.tasks ?? inUse.tasks?.length ?? 0;
  const dialogs = inUse.links?.dialogs ?? 0;
  return (
    <div role="alert" data-file-in-use className="-mt-3 mb-5 rounded-2xl bg-warning-soft px-3 py-2 text-sm text-ink">
      <p>{t("Файл прикреплён другими участниками: задач — {tasks}, диалогов — {dialogs}.", { tasks, dialogs })}</p>
      {inUse.tasks && inUse.tasks.length > 0 && (
        <p className="mt-1 text-xs text-muted [overflow-wrap:anywhere]">{inUse.tasks.map((x) => `#${x.number} ${x.title}`).join(", ")}</p>
      )}
      <p className="mt-1">
        {inUse.can_force
          ? t("Удаление снимет привязки других участников.")
          : t("Удалить его может только владелец проекта. Свою привязку можно снять в задаче или диалоге — файл останется в проекте.")}
      </p>
    </div>
  );
}

export type RowProps = {
  file: UserFile; canEdit: boolean;
  /** Кнопка «Удалить»; без поля — как canEdit */
  canDelete?: boolean;
  /** Строка под именем вместо «размер · дата» */
  meta?: ReactNode; open: boolean; onToggle: () => void; onDelete: () => void;
  /** Только владельцу проекта и не во время чтения */
  onReread?: () => void; rereading?: boolean; rereadError?: string | null;
  /** D2: технический паспорт поверх чертежа (флаг VITE_PART_PASSPORT_ENABLED) */
  onPassport?: () => void;
  /** С1: файл в Студии — чертёж в режиме «Лист», модель в «3D» (флаг VITE_STUDIO_SHEETS_ENABLED) */
  onStudio?: () => void;
  /** Вместо значка формата — например, миниатюра картинки */
  icon?: ReactNode;
  /** Кнопки перед «Удалить» (скачать, просмотр) */
  actions?: ReactNode;
  /** Строка под состоянием (в каких задачах файл) */
  extra?: ReactNode;
};

export function FileRow({ file, canEdit, canDelete = canEdit, meta, open, onToggle, onDelete, onReread, rereading, rereadError, onPassport, onStudio, icon, actions, extra }: RowProps) {
  // Вложение без чтения (stored_only): ни карточки «Как я понял», ни подтверждения значений
  const readable = (file.status === "ready" || file.status === "partial") && !file.stored_only;
  // У карточки свойств (модели КОМПАС, NX, SolidWorks, T-FLEX) числовых значений для подтверждения нет — счётчик «значений: 0» только сбивает
  const noValues = isPropertiesOnly(file.ext) || file.kind === "mesh";
  const counts = [
    file.kind === "mesh" ? t("Расчётная модель") : null,
    file.chunks != null ? t("фрагментов: {n}", { n: file.chunks }) : null,
    readable && !noValues ? t("значений: {n}", { n: file.values_total }) : null,
    // values_confirm — сколько прочитано с низкой уверенностью (счёт сервера при чтении, подтверждения его не меняют);
    // сколько ещё ждут подтверждения — в карточке «Как я понял»
    readable && file.kind !== "mesh" && file.values_confirm > 0 ? t("с низкой уверенностью: {n}", { n: file.values_confirm }) : null,
  ].filter(Boolean);
  return (
    <li data-file={file.id} data-status={file.status} className="rounded-2xl bg-panel ring-1 ring-line/70">
      <div className="flex items-start gap-3 p-3 sm:p-4">
        {icon ?? <FileIcon file={file} />}
        <div className="min-w-0 flex-1">
          <p className="font-medium text-ink [overflow-wrap:anywhere]">{file.name}</p>
          <p data-file-meta className="mt-0.5 text-xs text-muted [overflow-wrap:anywhere]">{meta ?? <>{formatSize(file.size)} · {formatDate(file.created_at)}</>}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            {file.stored_only
              ? <span data-status-badge data-stored-only title={t("Хранится без чтения: значения из него не извлекаются")} className="inline-flex items-center gap-1 rounded-full bg-panel-2 px-2 py-0.5 font-medium text-ink-2 ring-1 ring-line">
                  <Paperclip aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />{t("Вложение")}
                </span>
              : <span data-status-badge className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ring-1 ${STATUS_TONE[file.status]}`}>
                  <StatusIcon status={file.status} />{t(STATUS_LABEL[file.status])}
                </span>}
            {counts.length > 0 && <span data-counts className="text-muted">{counts.join(" · ")}</span>}
          </div>
          {file.error_code && <p data-file-error className="mt-1 text-xs text-danger">{errorText(file.error_code)}</p>}
          {rereadError && <p role="alert" data-reread-row-error className="mt-1 text-xs text-danger">{rereadError}</p>}
          {extra}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {readable && (
            <button type="button" data-open-card onClick={onToggle} aria-expanded={open}
              className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[13px] font-medium text-accent-text transition-colors hover:bg-panel-3 focus-visible:outline-2 focus-visible:outline-accent">
              <span className="max-sm:sr-only">{t("Как я понял")}</span>
              <ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
            </button>
          )}
          {onPassport && readable && (
            <button type="button" data-open-passport onClick={onPassport} title={t("Технический паспорт")} aria-label={t("Технический паспорт «{name}»", { name: file.name })}
              className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[13px] font-medium text-accent-text transition-colors hover:bg-panel-3 focus-visible:outline-2 focus-visible:outline-accent">
              <ClipboardList aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />
              <span className="max-sm:sr-only">{t("Технический паспорт")}</span>
            </button>
          )}
          {onStudio && readable && (
            <button type="button" data-open-studio-sheet onClick={onStudio} title={t("Открыть в Студии")} aria-label={t("Открыть «{name}» в Студии", { name: file.name })}
              className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[13px] font-medium text-accent-text transition-colors hover:bg-panel-3 focus-visible:outline-2 focus-visible:outline-accent">
              <DraftingCompass aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />
              <span className="max-sm:sr-only">{t("В Студии")}</span>
            </button>
          )}
          {actions}
          {onReread && !file.stored_only && (
            <button type="button" data-reread onClick={onReread} disabled={rereading} title={t("Перечитать")} aria-label={t("Перечитать «{name}»", { name: file.name })}
              className="rounded-full p-2 text-muted transition-colors hover:bg-panel-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50">
              <RotateCw aria-hidden="true" className={`h-4 w-4 ${rereading ? "animate-spin" : ""}`} strokeWidth={1.8} />
            </button>
          )}
          {canDelete && (
            <button type="button" data-delete onClick={onDelete} aria-label={t("Удалить «{name}»", { name: file.name })}
              className="rounded-full p-2 text-muted transition-colors hover:bg-danger-soft hover:text-danger focus-visible:outline-2 focus-visible:outline-accent">
              <Trash2 aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />
            </button>
          )}
        </div>
      </div>
      {open && readable && <div className="px-3 pb-3 sm:px-4 sm:pb-4"><FileCard file={file} canEdit={canEdit} /></div>}
    </li>
  );
}

