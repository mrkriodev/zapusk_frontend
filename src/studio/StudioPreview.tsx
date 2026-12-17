import { Suspense, useRef, useState } from "react";
import { lazyChunk } from "../utils/lazyChunk";
import { Grid3x3, Loader2, Maximize2, RotateCcw } from "lucide-react";
import { getLocale, t } from "../i18n/i18n";
import { useStlViewer } from "../viewer/useStlViewer";

const StlViewerModal = lazyChunk(() => import("../viewer/StlViewerModal"));

export type StudioPreviewProps = {
  /** Источник STL (например, файл с админ-токеном) */
  load: () => Promise<ArrayBuffer>;
  /** Ключ источника: смена — перезагрузка */
  sourceKey: string;
  /** Подпись холста для чтения с экрана */
  label: string;
  /** Заголовок окна Студии */
  title: string;
  /** Подпись формата в окне Студии */
  formatLabel?: string;
  compact?: boolean;
  /** Разговор и версия модели: для инструментов Студии, которым нужен сервер; без них такие инструменты скрыты */
  conversationId?: string;
  version?: number;
};

const fmt = (n: number) => n.toLocaleString(getLocale(), { maximumFractionDigits: n < 10 ? 2 : 1 });

/**
 * Встроенный просмотр модели с переходом в полное окно Студии (общий StlViewerModal: измерения, сечения, поля…).
 * Используется в admin.zapusk.io вместо отдельного просмотрщика; файл грузится один раз на каждое открытие.
 */
export default function StudioPreview({ load, sourceKey, label, title, formatLabel, compact, conversationId = "", version = 0 }: StudioPreviewProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const { status, info, wire, setWire, reset, retry } = useStlViewer(mountRef, load, sourceKey);
  const [studio, setStudio] = useState(false);
  const tool = "flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium ring-1 transition-colors disabled:opacity-50";
  const off = `${tool} bg-card/90 text-ink ring-line hover:bg-panel-3`;
  const on = `${tool} bg-accent-soft text-accent-text ring-accent/40`;

  return (
    <div className="overflow-hidden rounded-xl border border-line" data-studio-preview>
      <div className={`relative bg-[radial-gradient(circle_at_50%_40%,var(--color-card),var(--color-panel-3))] ${compact ? "h-[280px] sm:h-[320px]" : "h-[340px] sm:h-[400px]"}`}>
        <div ref={mountRef} className="absolute inset-0" role="img" aria-label={label} />
        {status === "ready" && (
          <div className="absolute right-2 top-2 flex flex-wrap justify-end gap-1.5">
            <button type="button" className={off} onClick={reset}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> {t("Исходный вид")}
            </button>
            <button type="button" aria-pressed={wire} className={wire ? on : off} onClick={() => setWire((w) => !w)}>
              <Grid3x3 className="h-3.5 w-3.5" aria-hidden="true" /> {t("Каркас")}
            </button>
            <button type="button" className={off} onClick={() => setStudio(true)} aria-haspopup="dialog">
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" /> {t("Открыть в Студии")}
            </button>
          </div>
        )}
        {status === "loading" && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> {t("Загрузка модели…")}
          </div>
        )}
        {status === "error" && (
          <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm text-danger">
            {t("Не удалось загрузить STL-файл.")}
            <button type="button" onClick={retry} className="rounded-full bg-card px-4 py-1.5 font-medium text-ink ring-1 ring-line">{t("Повторить")}</button>
          </div>
        )}
      </div>
      <div className="flex min-h-10 items-center border-t border-line bg-card px-3 py-2 text-xs text-muted">
        {info ? (
          <span>
            {t("Габариты")}: <b className="font-medium text-ink">{fmt(info.size.x)} × {fmt(info.size.y)} × {fmt(info.size.z)} {t("мм")}</b> · {t("Треугольников").toLowerCase()}: <b className="font-medium text-ink">{info.triangles.toLocaleString(getLocale())}</b>
          </span>
        ) : (
          <span>{status === "error" ? t("Модель не загружена") : "\u00a0"}</span>
        )}
      </div>
      {studio && (
        <Suspense fallback={null}>
          <StlViewerModal conversationId={conversationId} version={version} title={title} formatLabel={formatLabel ?? t("STL · только просмотр")}
            load={load} downloads={[]} onClose={() => setStudio(false)} />
        </Suspense>
      )}
    </div>
  );
}
