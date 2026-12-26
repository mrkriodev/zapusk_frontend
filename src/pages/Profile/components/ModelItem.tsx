import { Link } from "react-router-dom";
import { ArrowUpRight, Download, ExternalLink, Factory, FolderPlus, PackageCheck, PenLine, Rotate3d, Send, Store, Trash2, Undo2 } from "lucide-react";
import ModelThumbnail from "../../../viewer/ModelThumbnail";
import PlanDownloadNote from "../../../studio/PlanDownloadNote";
import CadDownloadButton from "../../../cadDownload/CadDownloadButton";
import ListingStatus, { ListingStatusBadge } from "./ListingStatus";
import AuthorNameToggle from "./AuthorNameToggle";
import type { ModelItemProps } from "../../../types/UITypes/profileTypes";
import { canResubmit, canWithdraw, hasPendingEdit } from "../../../modelplace/listingStatus";
import { getLocale, t } from "../../../i18n/i18n";
import { useAccess } from "../../../access/trial";
import { PlanLink } from "../../../access/AccessUI";

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString(getLocale(), { day: "2-digit", month: "2-digit", year: "numeric" });

const secondary = "mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-panel-2 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-panel-3 disabled:opacity-60";

export default function ModelItem({ model, canDownload, listing, listingBusy, onOpen, onDelete, onPublish, onEditListing, onWithdraw, onView, onOrder, onAddToProject, exportActions }: ModelItemProps) {
  // T132: на FREE публикация и заказ на Фабрике — на платном тарифе
  const access = useAccess();
  const title = model.title?.trim() || t("Без названия");
  const hasModel = model.current_version != null;
  // Отозванная заявка не мешает подать новую
  const active = listing && listing.status !== "withdrawn" ? listing : null;

  return (
    <div id={listing ? `listing-${listing.id}` : undefined} className="group relative scroll-mt-6 overflow-hidden rounded-2xl bg-panel p-3 ring-1 ring-line/70 transition-shadow hover:shadow-[0_8px_24px_rgb(0_0_0/0.06)] target:ring-2 target:ring-accent/60">
      <button
        type="button"
        onClick={() => onDelete(model)}
        aria-label={t("Удалить объект «{title}»", { title })}
        title={t("Удалить объект")}
        className="absolute right-5 top-5 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-card/90 text-muted shadow-sm ring-1 ring-line/70 transition-colors hover:bg-danger-soft hover:text-danger"
      >
        <Trash2 className="h-4 w-4" strokeWidth={1.8} />
      </button>

      {active && <ListingStatusBadge listing={active} className="absolute left-5 top-5 z-10 max-w-[calc(100%-5.5rem)]" />}

      <button
        type="button"
        onClick={() => (hasModel ? onView(model) : onOpen(model))}
        aria-label={hasModel ? t("Просмотр 3D модели «{title}»", { title }) : t("Открыть объект «{title}» в Лаборатории", { title })}
        className="relative mb-3 flex h-40 w-full items-center justify-center overflow-hidden rounded-xl bg-[radial-gradient(circle_at_50%_40%,var(--color-card),var(--color-panel-3))]"
      >
        <ModelThumbnail conversationId={model.id} version={model.current_version} title={title} mesh />
        {hasModel && (
          <span className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-card/90 px-2.5 py-1 text-xs font-medium text-ink shadow-sm ring-1 ring-line/70 transition-colors group-hover:bg-accent-strong group-hover:text-white group-hover:ring-accent">
            <Rotate3d className="h-3.5 w-3.5" strokeWidth={1.8} />
            {t("Просмотр 3D")}
          </span>
        )}
      </button>

      <div className="px-1">
        <h3 className="mb-3 text-[15px] font-medium text-ink">
          <button
            type="button"
            onClick={() => onOpen(model)}
            title={t("Открыть в Лаборатории")}
            aria-label={t("Открыть объект «{title}» в Лаборатории", { title })}
            className="flex max-w-full items-center gap-1 text-left hover:text-accent-text"
          >
            <span className="truncate">{title}</span>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.8} />
          </button>
        </h3>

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

      {active && <ListingStatus listing={active} />}

      {/* Legal v2: согласие показывать имя автора — включить или отозвать (заявка не отклонена) */}
      {active && active.status !== "rejected" && <AuthorNameToggle listing={active} />}

      {/* скачивание: studio.can_download (родитель) и features.download из GET /trial при STUDIO_FREE_ENFORCE */}
      {canDownload && !access.blocked("download") ? (
      <div className="flex flex-wrap justify-center gap-y-1.5">
        <CadDownloadButton disabled={!hasModel} errorClassName="basis-full justify-center text-xs"
          target={hasModel ? { conversationId: model.id, version: model.current_version as number, format: "stl", fileName: `${title}_v${model.current_version}.stl` } : null}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-accent-strong py-2.5 text-sm font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active disabled:cursor-not-allowed disabled:bg-panel-3 disabled:text-muted"
        >
          <Download className="h-4 w-4" />
          {hasModel ? t("Скачать STL") : t("Модели ещё нет")}
        </CadDownloadButton>
      </div>
      ) : (
        <PlanDownloadNote purchase={hasModel ? { conversationId: model.id, version: model.current_version as number } : undefined} />
      )}

      {/* C6: ZIP с моделью (STEP, 3MF, STL), паспортом изделия, ДНК и manifest — права как у обычного скачивания */}
      {hasModel && exportActions?.onDownloadPackage && !access.blocked("download") && (
        <button
          type="button"
          onClick={() => exportActions.onDownloadPackage?.(model)}
          disabled={exportActions.busy !== null}
          aria-label={t("Скачать пакет с паспортом «{title}»", { title })}
          className={secondary}
        >
          <PackageCheck className="h-4 w-4" strokeWidth={1.7} />
          {exportActions.busy === "package" ? t("Готовим пакет…") : t("Скачать пакет с паспортом")}
        </button>
      )}

      {hasModel && !active && access.blocked("publish") && (
        <PlanLink feature="publish" name="Разместить в Моделплейсе" className={secondary}>
          <Store className="h-4 w-4" strokeWidth={1.7} />{t("Разместить в Моделплейсе")}
        </PlanLink>
      )}

      {hasModel && !active && !access.blocked("publish") && (
        <button
          type="button"
          onClick={() => onPublish(model)}
          aria-label={t("Разместить «{title}» в Моделплейсе", { title })}
          className={secondary}
        >
          <Store className="h-4 w-4" strokeWidth={1.7} />
          {t("Разместить в Моделплейсе")}
        </button>
      )}

      {active?.published && active.status !== "unpublished" && active.status !== "hidden_claim" && (
        <Link to={`/modelplace/${encodeURIComponent(active.id)}`} aria-label={t("Открыть «{title}» в Моделплейсе", { title })} className={secondary}>
          <ExternalLink className="h-4 w-4" strokeWidth={1.7} />
          {t("Открыть в Моделплейсе")}
        </Link>
      )}

      {active && canResubmit(active) && (
        <button
          type="button"
          disabled={listingBusy}
          onClick={() => onEditListing(model, active)}
          aria-label={t("Исправить и отправить «{title}»", { title })}
          className={secondary}
        >
          <PenLine className="h-4 w-4" strokeWidth={1.7} />
          {t("Исправить и отправить")}
        </button>
      )}

      {active && canWithdraw(active) && (
        <button
          type="button"
          disabled={listingBusy}
          onClick={() => onWithdraw(model, active)}
          aria-label={hasPendingEdit(active) ? t("Отозвать правку «{title}»", { title }) : t("Отозвать «{title}» с проверки", { title })}
          className={secondary}
        >
          <Undo2 className="h-4 w-4" strokeWidth={1.7} />
          {hasPendingEdit(active) ? t("Отозвать правку") : t("Отозвать")}
        </button>
      )}

      {hasModel && access.blocked("factory") && (
        <PlanLink feature="factory" name="Разместить заказ на производство" className={secondary}>
          <Factory className="h-4 w-4" strokeWidth={1.7} />{t("Разместить заказ на производство")}
        </PlanLink>
      )}

      {hasModel && !access.blocked("factory") && exportActions && (
        <button
          type="button"
          onClick={() => exportActions.onSendToFactory(model)}
          disabled={exportActions.busy !== null}
          aria-label={t("Отправить на Фабрику «{title}»", { title })}
          className={secondary}
        >
          <Send className="h-4 w-4" strokeWidth={1.7} />
          {exportActions.busy === "handoff" ? t("Отправка…") : t("Отправить на Фабрику")}
        </button>
      )}

      {/* Без C6 (флаг сервера выключен) — прежний переход на Фабрику с объектом */}
      {hasModel && !access.blocked("factory") && !exportActions && (
        <button
          type="button"
          onClick={() => onOrder(model)}
          aria-label={t("Разместить заказ на производство «{title}»", { title })}
          className={secondary}
        >
          <Factory className="h-4 w-4" strokeWidth={1.7} />
          {t("Разместить заказ на производство")}
        </button>
      )}

      {onAddToProject && (
        <button
          type="button"
          data-testid="to-project"
          onClick={() => onAddToProject(model)}
          aria-label={t("Добавить «{title}» в проект", { title })}
          className={secondary}
        >
          <FolderPlus className="h-4 w-4" strokeWidth={1.7} />
          {t("В проект")}
        </button>
      )}
    </div>
  );
}
