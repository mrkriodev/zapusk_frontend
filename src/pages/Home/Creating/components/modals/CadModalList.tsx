import { useEffect, useId, type CSSProperties } from "react";
import DownloadPurchase from "../../../../../billing/DownloadPurchase";
import { Download, FileText, Package, Rotate3d, X } from "lucide-react";
import type { CadModalListProps } from "../../../../../types/UITypes/creatingTypes";
import type { CadDownloadFormat } from "../../../../../types/apiTypes/CadTypes";
import CadDownloadButton from "../../../../../cadDownload/CadDownloadButton";
import type { CadTarget } from "../../../../../cadDownload/cadDownloads";
import { t, getLocale } from "../../../../../i18n/i18n";
import ModelThumbnail from "../../../../../viewer/ModelThumbnail";
import AssemblyParts from "../cad/AssemblyParts";
import RestoreVersion from "../../../../../lab/dna/RestoreVersion";
import { hasLabDna, sameInputAs, shortChecksum } from "../../../../../lab/dna/dnaUi";

/** Файл версии для скачивания; имя — запасное, если сервер не прислал своё */
const target = (model: CadModalListProps["models"][number], format: CadDownloadFormat): CadTarget => ({
  conversationId: model.conversationId,
  version: model.version,
  format,
  fileName: format === "model_params" ? `model_v${model.version}_params.json` : `model_v${model.version}.${format}`,
});

export default function CadModalList({ models, isLoading, canDownload = true, onReport, onView, onClose, popoverRef, anchorTop, canRestore = false }: CadModalListProps) {
  const latest = models.reduce((max, model) => Math.max(max, model.version), 0);
  const cads = models.map((model) => model.cad);
  const btn = "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors disabled:opacity-50";
  const titleId = useId();
  // Поповер — диалог без затемнения (T74): фокус переходит в него, после закрытия возвращается на кнопку.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    popoverRef.current?.focus({ preventScroll: true });
    return () => { if (opener?.isConnected) opener.focus({ preventScroll: true }); };
  }, [popoverRef]);
  // На десктопе — на уровне строки проекта, а не всегда под шапкой; не выходит за низ окна
  const top = anchorTop == null ? 112 : Math.max(16, Math.min(anchorTop - 12, window.innerHeight - 392));
  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      style={{ "--pop-top": `${top}px` } as CSSProperties}
      className="fixed left-3 right-3 top-20 z-[60] outline-none lg:left-[252px] lg:right-auto lg:top-[var(--pop-top)] lg:w-80"
    >
      <div className="overflow-hidden rounded-2xl bg-card shadow-[0_16px_48px_rgb(0_0_0/0.16)] ring-1 ring-line">
        <div className="flex items-center gap-2 px-4 py-3">
          <Package className="h-4 w-4 shrink-0 text-ink-2" strokeWidth={1.7} />
          <span id={titleId} className="truncate text-sm font-medium text-ink">{t("Сгенерированные модели")}</span>
          <button onClick={onClose} className="ml-auto rounded-full p-1 text-muted hover:bg-panel-2 hover:text-ink" aria-label={t("Закрыть список моделей")}><X className="h-4 w-4" /></button>
        </div>
        <div className="thin-scroll max-h-80 space-y-1.5 overflow-y-auto px-2 pb-2">
          {isLoading && <div className="px-2 py-3 text-sm text-muted">{t("Загрузка моделей...")}</div>}
          {!isLoading && models.length === 0 && <div className="px-2 py-3 text-sm text-muted">{t("У этого чата пока нет CAD-файлов")}</div>}
          {!isLoading && models.map((model) => (
            <section key={model.id} className="flex flex-wrap gap-x-3 rounded-xl bg-panel p-3">
              {model.hasStl && <button type="button" onClick={() => onView(model)} aria-label={t("Просмотр 3D: версия {version}", { version: model.version })} title={t("Просмотр 3D")} className="group h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-[radial-gradient(circle_at_50%_40%,var(--color-card),var(--color-panel-3))] ring-1 ring-line/60 hover:ring-accent [&_svg]:h-7 [&_svg]:w-7 [&_img]:p-1"><ModelThumbnail conversationId={model.conversationId} version={model.version} title={t("Версия {version}", { version: model.version })} /></button>}
              <div className="min-w-0 flex-1">
              <div className="mb-2 flex items-baseline justify-between gap-2"><span className="text-sm font-medium text-ink">{t("Версия {version}", { version: model.version })}</span><span className="text-xs text-muted">{new Date(model.createdAt).toLocaleString(getLocale())}</span></div>
              {hasLabDna(model.cad) && (model.cad.restored_from != null || sameInputAs(model.cad, cads) != null || model.cad.dna_checksum) && (
                <div className="-mt-1 mb-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                  {model.cad.restored_from != null && <span data-restored-from={model.cad.restored_from} className="rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent-text">{t("восстановлена из v{version}", { version: model.cad.restored_from })}</span>}
                  {sameInputAs(model.cad, cads) != null && <span data-same-input={sameInputAs(model.cad, cads)} className="rounded-full bg-panel-2 px-2 py-0.5 text-muted">{t("тот же вход, что v{version}", { version: sameInputAs(model.cad, cads) ?? 0 })}</span>}
                  {model.cad.dna_checksum && <span title={model.cad.dna_checksum} className="text-muted">{t("ДНК")} <code className="font-mono">{shortChecksum(model.cad.dna_checksum)}</code></span>}
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => onReport(model)} className={`${btn} bg-card text-ink ring-1 ring-line hover:bg-panel-2`}><FileText className="h-3 w-3" />{t("Отчёт")}</button>
                {model.hasStl && <button type="button" onClick={() => onView(model)} className={`${btn} bg-card text-ink ring-1 ring-line hover:bg-panel-2`}><Rotate3d className="h-3 w-3" />{t("3D")}</button>}
                {canDownload && model.hasStl && <CadDownloadButton target={target(model, "stl")} ariaLabel={t("Скачать {format} версии {version}", { format: "STL", version: model.version })} className={`${btn} bg-accent-strong text-white enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active`}><Download className="h-3 w-3" />STL</CadDownloadButton>}
                {canDownload && model.hasStep && <CadDownloadButton target={target(model, "step")} ariaLabel={t("Скачать {format} версии {version}", { format: "STEP", version: model.version })} className={`${btn} bg-accent-strong text-white enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active`}><Download className="h-3 w-3" />STEP</CadDownloadButton>}
                {canDownload && model.has3mf && <CadDownloadButton target={target(model, "3mf")} ariaLabel={t("Скачать {format} версии {version}", { format: "3MF", version: model.version })} className={`${btn} bg-accent-strong text-white enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active`}><Download className="h-3 w-3" />3MF</CadDownloadButton>}
                {model.hasModelParams && <CadDownloadButton target={target(model, "model_params")} className={`${btn} bg-panel-3 text-ink hover:bg-line-strong`}><Download className="h-3 w-3" />JSON</CadDownloadButton>}
                {canRestore && hasLabDna(model.cad) && model.version !== latest && <RestoreVersion cad={model.cad} latest={latest} />}
              </div>
              {/* Тарифы v2: на FREE версию можно купить для скачивания (за флагом оплаты) */}
              {!canDownload && (model.hasStl || model.hasStep) && (
                <DownloadPurchase compact conversationId={model.conversationId} version={model.version} />
              )}
              </div>
              {canDownload && model.hasStep && <AssemblyParts conversationId={model.conversationId} version={model.version} />}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
