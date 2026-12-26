import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import { Box, Download, Grid3x3, Loader2, RotateCcw, X } from "lucide-react";
import { fetchStl } from "./stlSource";
import { useStlViewer, type StlViewerOptions } from "./useStlViewer";
import { studioTools } from "./studio/registry";
import StudioPanel from "./studio/StudioPanel";
import type { StudioModel } from "./studio/types";
import { clearToolState, useToolState } from "./studio/toolState";
import { getLocale, t } from "../i18n/i18n";
import CadDownloadButton from "../cadDownload/CadDownloadButton";
import type { CadTarget } from "../cadDownload/cadDownloads";

/** Кнопка скачивания: target — файл версии через общую очередь (ход, защита от второго нажатия), иначе onClick */
export type StlViewerDownload = { label: string; onClick?: () => void; target?: CadTarget };

export type StlViewerProps = {
  conversationId: string;
  version: number;
  title: string;
  onClose: () => void;
  /** «Скачать STL» (старый вариант; если задан downloads — не используется) */
  onDownload?: () => void;
  /** Свой источник файла (по умолчанию STL версии через fetchStl) */
  load?: () => Promise<ArrayBuffer>;
  parse?: StlViewerOptions["parse"];
  onReady?: StlViewerOptions["onReady"];
  /** Подпись формата под заголовком (по умолчанию «STL · версия модели v…») */
  formatLabel?: string;
  /** Кнопки скачивания; [] — без кнопок (FREE) */
  downloads?: StlViewerDownload[];
  /** Слой поверх холста */
  children?: ReactNode;
  /** Без инструментов Студии (T175: вариант модели — ещё не версия, сравнение и поля версии к нему не относятся) */
  noTools?: boolean;
};

const fmt = (n: number) => n.toLocaleString(getLocale(), { maximumFractionDigits: n < 10 ? 2 : 1 });

/** Просмотр модели на платформе (Студия): вращение, масштаб, сдвиг, каркас, размеры и инструменты Студии. */
export default function StlViewerModal({ conversationId, version, title, onClose, onDownload, load, parse, onReady, formatLabel, downloads, children, noTools }: StlViewerProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const { status, info, viewer, wire, setWire, reset, retry } = useStlViewer(mountRef, load ?? (() => fetchStl(conversationId, version)), `${conversationId}:${version}`, { parse, onReady });
  const model: StudioModel = useMemo(() => ({ conversationId, version, title }), [conversationId, version, title]);
  const tools = useMemo(() => (noTools ? [] : studioTools.filter((tool) => tool.available?.(model) ?? true)), [model, noTools]);
  // Активный инструмент и его данные переживают перемонтирование окна (смена раскладки, темы, языка)
  const [toolId, setToolId] = useToolState<string | null>(model, "tool", null);
  const close = useCallback(() => { clearToolState(model); onClose(); }, [model, onClose]);
  const active = tools.find((tool) => tool.id === toolId) ?? null;
  const buttons = downloads ?? (onDownload ? [{ label: t("Скачать STL"), onClick: onDownload }] : []);
  const download = "flex h-9 items-center gap-1.5 rounded-full bg-accent-strong px-4 text-[13px] font-medium text-white transition-colors";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (toolId) setToolId(null);
      else close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, setToolId, toolId]);

  const toolBase = "flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium ring-1 transition-colors disabled:opacity-50";
  const tool = `${toolBase} bg-card text-ink ring-line hover:bg-panel-3`;
  const toolOn = `${toolBase} bg-accent-soft text-accent-text ring-accent/40`;
  const tab = "flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium transition-colors disabled:opacity-50 sm:px-3";
  // На телефоне у неактивных вкладок — только значок (название остаётся для читалок и в подсказке), чтобы все вкладки помещались
  const phoneHidden = "sr-only sm:not-sr-only";

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-6">
      <div className="absolute inset-0 bg-black/45" onClick={close} />
      <div role="dialog" aria-modal="true" aria-labelledby="stl-viewer-title" className="relative flex h-full max-h-[860px] w-full max-w-6xl flex-col overflow-hidden rounded-3xl bg-card shadow-[0_24px_64px_rgb(0_0_0/0.25)]">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div className="min-w-0 flex-1">
            <h2 id="stl-viewer-title" className="truncate text-[15px] font-medium text-ink sm:text-base" title={title}>{title}</h2>
            <p className="text-xs text-muted">{formatLabel ?? t("STL · версия модели v{version}", { version })}</p>
          </div>
          <button type="button" onClick={close} aria-label={t("Закрыть")} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink-2 text-surface transition-colors hover:bg-ink">
            <X className="h-4 w-4" />
          </button>
        </div>

        {tools.length > 0 && (
          <div role="tablist" aria-label={t("Инструменты Студии")} data-studio-tabs
            className="flex flex-wrap gap-1 border-b border-line px-3 py-2 sm:px-4">
            <button type="button" role="tab" aria-selected={!active} onClick={() => setToolId(null)} title={t("Просмотр")}
              className={`${tab} ${!active ? "bg-panel-2 text-ink ring-1 ring-line" : "text-ink-2 hover:bg-panel-2"}`}>
              <Box aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />
              <span className={active ? phoneHidden : undefined}>{t("Просмотр")}</span>
            </button>
            {tools.map((item) => (
              <button key={item.id} type="button" role="tab" aria-selected={active?.id === item.id} data-studio-tool={item.id}
                disabled={status !== "ready"} onClick={() => setToolId(active?.id === item.id ? null : item.id)} title={t(item.label)}
                className={`${tab} ${active?.id === item.id ? "bg-accent-soft text-accent-text ring-1 ring-accent/40" : "text-ink-2 hover:bg-panel-2"}`}>
                <item.icon aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />
                <span className={active?.id === item.id ? undefined : phoneHidden}>{t(item.label)}</span>
              </button>
            ))}
          </div>
        )}

        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <div className="relative min-h-0 flex-1 bg-[radial-gradient(circle_at_50%_40%,var(--color-card),var(--color-panel-3))]">
            <div ref={mountRef} className="absolute inset-0" aria-label={t("3D-просмотр модели «{title}»", { title })} />
            {children}
            {status === "loading" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-muted">
                <Loader2 className="h-6 w-6 animate-spin" />
                {t("Загрузка модели…")}
              </div>
            )}
            {status === "error" && (
              <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm text-danger">
                {t("Не удалось загрузить STL-файл.")}
                <button type="button" onClick={retry} className="rounded-full bg-card px-4 py-1.5 font-medium text-ink ring-1 ring-line">{t("Повторить")}</button>
              </div>
            )}
            {status === "ready" && !active && (
              <p className="pointer-events-none absolute bottom-3 left-1/2 hidden -translate-x-1/2 rounded-full bg-card/80 px-3 py-1 text-xs text-muted sm:block">
                {t("Вращение — левая кнопка, сдвиг — правая, масштаб — колесо")}
              </p>
            )}
          </div>
          {active && viewer && <StudioPanel key={active.id} tool={active} viewer={viewer} model={model} onClose={() => setToolId(null)} />}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3 sm:px-5">
          {info && (
            <dl className="mr-auto flex flex-wrap gap-x-5 gap-y-1 text-xs">
              <div><dt className="inline text-muted">{t("Габариты")}: </dt><dd className="inline font-medium text-ink">{fmt(info.size.x)} × {fmt(info.size.y)} × {fmt(info.size.z)} {t("мм")}</dd></div>
              <div><dt className="inline text-muted">{t("Треугольников")}: </dt><dd className="inline font-medium text-ink">{info.triangles.toLocaleString(getLocale())}</dd></div>
            </dl>
          )}
          {!info && <span className="mr-auto" />}
          <button type="button" className={tool} onClick={reset} disabled={status !== "ready"}>
            <RotateCcw className="h-4 w-4" strokeWidth={1.8} />
            {t("Исходный вид")}
          </button>
          <button type="button" className={wire ? toolOn : tool} aria-pressed={wire} onClick={() => setWire((w) => !w)} disabled={status !== "ready"}>
            <Grid3x3 className="h-4 w-4" strokeWidth={1.8} />
            {t("Каркас")}
          </button>
          {buttons.map((button) => button.target ? (
            <CadDownloadButton key={button.label} target={button.target} errorClassName="order-last basis-full justify-end text-xs"
              className={`${download} enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active`}>
              <Download className="h-4 w-4" />
              {button.label}
            </CadDownloadButton>
          ) : (
            <button key={button.label} type="button" onClick={button.onClick} className={`${download} enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active`}>
              <Download className="h-4 w-4" />
              {button.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
