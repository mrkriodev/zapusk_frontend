import { Box, Clock, Download, Store, Trash2 } from "lucide-react";
import type { ModelItemProps } from "../../../types/UITypes/profileTypes";
import { getLocale, t } from "../../../i18n/i18n";

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString(getLocale(), { day: "2-digit", month: "2-digit", year: "numeric" });

export default function ModelItem({ model, isDownloading, isListed, onOpen, onDownload, onDelete, onPublish, onWithdraw }: ModelItemProps) {
  const title = model.title?.trim() || t("Без названия");
  const hasModel = model.current_version != null;

  return (
    <div className="group relative overflow-hidden rounded-2xl bg-panel p-3 ring-1 ring-line/70 transition-shadow hover:shadow-[0_8px_24px_rgb(0_0_0/0.06)]">
      <button
        type="button"
        onClick={() => onDelete(model)}
        aria-label={t("Удалить объект «{title}»", { title })}
        title={t("Удалить объект")}
        className="absolute right-5 top-5 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-card/90 text-muted shadow-sm ring-1 ring-line/70 transition-colors hover:bg-danger-soft hover:text-danger"
      >
        <Trash2 className="h-4 w-4" strokeWidth={1.8} />
      </button>

      {isListed && (
        <span className="absolute left-5 top-5 z-10 flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-1 text-xs font-medium text-warning">
          <Clock className="h-3.5 w-3.5" strokeWidth={1.8} />
          {t("На проверке в Моделплейсе")}
        </span>
      )}

      <button
        type="button"
        onClick={() => onOpen(model)}
        aria-label={t("Открыть объект «{title}» в Лаборатории", { title })}
        className="mb-3 flex h-40 w-full items-center justify-center rounded-xl bg-[radial-gradient(circle_at_50%_40%,var(--color-card),var(--color-panel-3))]"
      >
        <Box className="h-16 w-16 text-subtle transition-transform group-hover:scale-110" strokeWidth={1.2} />
      </button>

      <div className="px-1">
        <h3 className="mb-3 truncate text-[15px] font-medium text-ink" title={title}>{title}</h3>

        <dl className="mb-4 grid grid-cols-2 gap-3 text-xs">
          <div>
            <dt className="text-muted">{t("Дата")}</dt>
            <dd className="mt-0.5 font-medium text-ink">{formatDate(model.updated_at)}</dd>
          </div>
          <div>
            <dt className="text-muted">{t("Версия модели")}</dt>
            <dd className="mt-0.5 font-medium text-ink">{hasModel ? `v${model.current_version}` : "—"}</dd>
          </div>
        </dl>
      </div>

      <button
        type="button"
        onClick={() => onDownload(model)}
        disabled={!hasModel || isDownloading}
        className="flex w-full items-center justify-center gap-2 rounded-full bg-accent py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-panel-3 disabled:text-muted"
      >
        <Download className="h-4 w-4" />
        {isDownloading ? t("Скачивание…") : hasModel ? t("Скачать STL") : t("Модели ещё нет")}
      </button>

      {hasModel && (
        <button
          type="button"
          onClick={() => (isListed ? onWithdraw(model) : onPublish(model))}
          aria-label={isListed ? t("Отозвать «{title}» с проверки", { title }) : t("Разместить «{title}» в Моделплейсе", { title })}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-panel-2 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-panel-3"
        >
          <Store className="h-4 w-4" strokeWidth={1.7} />
          {isListed ? t("Отозвать с проверки") : t("Разместить в Моделплейсе")}
        </button>
      )}
    </div>
  );
}
