import { Factory, X } from "lucide-react";
import { useEffect } from "react";
import { reachGoal } from "../../analytics/metrika";
import { useSearchParams } from "react-router-dom";
import ModelThumbnail from "../../viewer/ModelThumbnail";
import { useGetConservationByIdQuery } from "../../api/repository/ConversationsApi";
import { t } from "../../i18n/i18n";

/** Объект, выбранный для заказа на производство из карточки «Мои объекты» (/factory?object=…&version=…) */
export default function FactoryOrderObject() {
  const [params, setParams] = useSearchParams();
  const id = params.get("object");
  const version = Number(params.get("version"));
  // Диалог по id (из кеша, если пришли из чата), а не поиск среди первых 100 в списке
  const { data } = useGetConservationByIdQuery(id ?? "", { skip: !id });
  const valid = !!id && Number.isFinite(version) && version > 0;
  // Цель Метрики: начат заказ на производство — в Фабрику пришли с объектом и версией
  // («Изготовить деталь» в чате Лаборатории или «Заказать» в «Мои объекты»)
  useEffect(() => {
    if (valid) reachGoal("factory_order_start", { version });
  }, [valid, id, version]);
  if (!id || !Number.isFinite(version) || version <= 0) return null;
  const title = data?.title?.trim() || t("Без названия");

  return (
    <section aria-label={t("Объект для заказа")} className="mx-auto mb-4 flex max-w-2xl items-center gap-4 rounded-2xl bg-panel p-3 ring-1 ring-line/70">
      <div className="h-20 w-28 shrink-0 overflow-hidden rounded-xl bg-[radial-gradient(circle_at_50%_40%,var(--color-card),var(--color-panel-3))]">
        <ModelThumbnail conversationId={id} version={version} title={title} mesh />
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <Factory className="h-3.5 w-3.5" strokeWidth={1.8} />
          {t("Объект для заказа")}
        </p>
        <p className="mt-0.5 truncate text-[15px] font-medium text-ink">{title}</p>
        <p className="text-xs text-muted">{t("Версия модели")} v{version}</p>
      </div>
      <button
        type="button"
        onClick={() => setParams({})}
        aria-label={t("Убрать объект из заказа")}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-panel-3 hover:text-ink"
      >
        <X className="h-4 w-4" strokeWidth={1.8} />
      </button>
    </section>
  );
}
