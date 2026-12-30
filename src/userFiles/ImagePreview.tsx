import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Box, ChevronLeft, ChevronRight, Download, Image as ImageIcon, Loader2, X } from "lucide-react";
import { t } from "../i18n/i18n";
import type { UserFile } from "../types/apiTypes/UserFilesTypes";
import { canDownload, canView, hasSheet, downloadUserFile, useNearScreen, usePreviewImage, useSheetUrl, useSmallImage } from "./fileBlob";
import { KindIcon } from "./KindIcon";
import { isTiff } from "./formats";
import { formatSize } from "./texts";
import { fileErrorText } from "./fileErrors";
import { trapTab } from "./focusTrap";
import { FullscreenImage } from "../components/Fullscreen";
import { isFullscreen } from "../components/fullscreenState";
import type { UploadError } from "../api/repository/UserFilesApi";
import { lazyChunk } from "../utils/lazyChunk";

// three.js — своим чанком: список файлов и картинки его не грузят
const UserFileStudio = lazyChunk(() => import("../chatFiles/UserFileStudio"));

/** Миниатюра 48×48 вместо значка формата; пока грузится или не вышло — значок. Чертёж и модель — целиком на белом, фото — с обрезкой */
export function FileThumb({ file, onOpen }: { file: UserFile; onOpen?: () => void }) {
  const [ref, near] = useNearScreen();
  const { url } = useSmallImage(file, near);
  const box = "flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-panel-2 text-ink-2 ring-1 ring-line";
  const inner = url ? <img src={url} alt="" data-file-thumbnail className={`h-full w-full ${file.has_thumbnail || !canView(file) ? "bg-white object-contain" : "object-cover"}`} /> : <KindIcon file={file} />;
  if (!onOpen) return <span ref={ref} data-thumb className={box}>{inner}</span>;
  return (
    <button ref={ref} type="button" data-thumb data-open-preview onClick={onOpen} aria-label={t("Посмотреть «{name}»", { name: file.name })}
      className={`${box} transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent`}>{inner}</button>
  );
}

/** Миниатюра строки файла вместе с просмотром по нажатию */
export function RowThumb({ file }: { file: UserFile }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return <><FileThumb file={file} onOpen={() => setOpen(true)} />{open && <ImagePreview file={file} onClose={close} />}</>;
}

/** Кнопка «Скачать»: fetch с токеном → Blob → сохранение под именем файла; ошибка — под кнопкой через onError */
export function DownloadButton({ file, onError, compact = false }: { file: UserFile; onError: (text: string | null) => void; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  if (!canDownload(file)) return null;
  const run = async () => {
    setBusy(true);
    onError(null);
    try {
      await downloadUserFile(file);
    } catch (e) {
      const err = e as UploadError;
      onError(fileErrorText(err.code, err.message));
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" data-download onClick={() => void run()} disabled={busy} title={t("Скачать")} aria-label={t("Скачать «{name}»", { name: file.name })}
      className={`inline-flex items-center gap-1 rounded-full text-[13px] font-medium text-accent-text transition-colors hover:bg-panel-3 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50 ${compact ? "p-2" : "px-3 py-1.5"}`}>
      {busy ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : <Download aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />}
      {!compact && <span className="max-sm:sr-only">{t("Скачать")}</span>}
    </button>
  );
}

const PAGE_BUTTON = "rounded-full p-2 text-muted hover:bg-panel-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40";
const VIEW_BUTTON = "inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-[13px] font-medium text-ink ring-1 ring-line hover:bg-panel-3 focus-visible:outline-2 focus-visible:outline-accent";

/** Просмотр файла: модель с сеткой — сразу в 3D (картинка внутри файла САПР обычно мелкая), остальное — картинкой */
export function ImagePreview({ file, onClose }: { file: UserFile; onClose: () => void }) {
  const solid = Boolean(file.has_preview_mesh) && !canView(file) && !hasSheet(file);
  const [picture, setPicture] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!solid || picture) return <PictureWindow file={file} onClose={onClose} onSolid={solid ? () => setPicture(false) : undefined} />;
  return createPortal(
    <Suspense fallback={null}>
      <UserFileStudio fileId={file.id} title={file.name} onClose={onClose}>
        <div data-solid-preview={file.id} className="absolute left-3 top-3 z-30 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-2">
          {file.has_thumbnail && (
            <button type="button" data-show-picture onClick={() => setPicture(true)} className={VIEW_BUTTON}>
              <ImageIcon aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />{t("Картинка")}
            </button>
          )}
          {canDownload(file) && <span className="rounded-full bg-card ring-1 ring-line"><DownloadButton file={file} onError={setError} /></span>}
          {error && <p role="alert" className="rounded-full bg-card px-3 py-1 text-xs text-danger">{error}</p>}
        </div>
      </UserFileStudio>
    </Suspense>,
    document.body,
  );
}

/** Просмотр картинки поверх страницы: Esc и крестик закрывают, фокус возвращается на кнопку, с которой открыли */
function PictureWindow({ file, onClose, onSolid }: { file: UserFile; onClose: () => void; onSolid?: () => void }) {
  const first = usePreviewImage(file);
  // спецификация .spw бывает на нескольких листах: следующий загружаем заранее, нет его — листать некуда
  const [page, setPage] = useState(1);
  const spec = first.source === "sheet" && Boolean(first.url) && file.ext.toLowerCase() === ".spw";
  const other = useSheetUrl(file, spec && page > 1 ? page : null);
  const next = useSheetUrl(file, spec ? page + 1 : null);
  const { url, failed, source } = page > 1 ? { ...other, source: first.source } : first;
  const kompas = [".cdw", ".frw"].includes(file.ext.toLowerCase());
  const drawn = [".step", ".stp", ".stl", ".obj", ".3mf", ".igs", ".iges"].includes(file.ext.toLowerCase());
  const note = !url ? null
    : source === "embedded" && drawn ? t("Картинка построена по 3D-модели из файла.")
    : source === "embedded" && !isTiff(file.ext.toLowerCase()) ? t("Картинка сохранена в самом файле, мелкий текст на ней может не читаться.")
    : source === "sheet" && kompas ? t("Лист построен без КОМПАС, часть линий и обозначений может быть не показана.")
    : spec ? t("Лист построен по строкам спецификации. Подписи не показаны, разбивка на листы может отличаться от файла.")
    : null;
  const [error, setError] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") return trapTab(e, boxRef.current);  // окно модальное: Tab не уходит на страницу под ним
      if (e.key !== "Escape" || isFullscreen()) return;  // Esc сначала выходит из полного экрана
      e.stopPropagation();
      onClose();
    };
    // в фазе перехвата: Esc закрывает просмотр, а не карточку задачи под ним
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      back?.focus?.();
    };
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-6">
      <div className="absolute inset-0 bg-black/70" onClick={onClose} />
      <div ref={boxRef} role="dialog" aria-modal="true" aria-labelledby="image-preview-title" data-image-preview={file.id}
        className="relative flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-card shadow-[0_24px_64px_rgb(0_0_0/0.3)] sm:rounded-3xl">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 id="image-preview-title" className="truncate text-sm font-medium text-ink" title={file.name}>{file.name}</h2>
            <p className="text-xs text-muted">{formatSize(file.size)}</p>
          </div>
          {onSolid && (
            <button type="button" data-show-solid onClick={onSolid} className={VIEW_BUTTON}>
              <Box aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />{t("3D-модель")}
            </button>
          )}
          <DownloadButton file={file} onError={setError} />
          <button ref={closeRef} type="button" onClick={onClose} aria-label={t("Закрыть")} className="rounded-full p-2 text-muted hover:bg-panel-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
        {error && <p role="alert" className="px-4 pt-2 text-xs text-danger">{error}</p>}
        <FullscreenImage tone={source === "file" ? "card" : "white"} className="flex min-h-[240px] flex-1 items-center justify-center overflow-auto bg-panel-2 p-2 sm:p-4">
          {url && <img src={url} alt={file.name} data-preview-img={source}
            className={`max-h-[calc(var(--app-h,100dvh)-11rem)] object-contain ${source === "file" ? "max-w-full" : `w-full bg-white ${source === "embedded" ? "max-w-[640px]" : ""}`}`} />}
          {!url && !failed && <Loader2 aria-label={t("Загрузка…")} className="h-6 w-6 animate-spin text-muted" />}
          {failed && <p role="alert" className="text-sm text-ink-2">{t("Не удалось показать картинку. Попробуйте скачать файл.")}</p>}
        </FullscreenImage>
        {spec && (page > 1 || next.url) && (
          <div className="flex items-center justify-center gap-2 border-t border-line px-4 py-1.5 text-[13px] text-ink-2">
            <button type="button" onClick={() => setPage((p) => p - 1)} disabled={page < 2} aria-label={t("Предыдущий лист")} className={PAGE_BUTTON}>
              <ChevronLeft aria-hidden="true" className="h-4 w-4" />
            </button>
            <span aria-live="polite" data-preview-page={page}>{t("Лист {n}", { n: page })}</span>
            <button type="button" onClick={() => setPage((p) => p + 1)} disabled={!next.url} aria-label={t("Следующий лист")} className={PAGE_BUTTON}>
              <ChevronRight aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        )}
        {note && <p data-preview-note className="border-t border-line px-4 py-2 text-xs text-muted">{note}</p>}
      </div>
    </div>,
    document.body,
  );
}
