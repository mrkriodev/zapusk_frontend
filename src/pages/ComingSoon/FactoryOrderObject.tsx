import { Factory, ShieldAlert, ShieldCheck, X } from "lucide-react";
import { useEffect } from "react";
import { reachGoal } from "../../analytics/metrika";
import { useLocation, useSearchParams } from "react-router-dom";
import ModelThumbnail from "../../viewer/ModelThumbnail";
import { useGetConservationByIdQuery } from "../../api/repository/ConversationsApi";
import { t } from "../../i18n/i18n";
import { handoffToken, readHandoff } from "../../exportPackage/support";

/** Объект, выбранный для заказа на производство из карточки «Мои объекты» (/factory?object=…&version=…).
 *  C6: после «Отправить на Фабрику» — ещё #handoff=<токен> во фрагменте (zapusk #253: токен не уходит в логи сервера и Метрику);
 *  пометка экспортного контроля из ответа handoff (sessionStorage) */
export default function FactoryOrderObject() {
  const [params, setParams] = useSearchParams();
  const { hash } = useLocation();
  const id = params.get("object");
  const version = Number(params.get("version"));
  // Диалог по id (из кеша, если пришли из чата), а не поиск среди первых 100 в списке
  const { data } = useGetConservationByIdQuery(id ?? "", { skip: !id });
  const valid = !!id && Number.isFinite(version) && version > 0;
  // Цель Метрики: начат заказ на производство — в Фабрику пришли с объектом и версией
  // («Разместить заказ на производство» в «Моих объектах»)
  useEffect(() => {
    if (valid) reachGoal("factory_order_start", { version });
  }, [valid, id, version]);
  if (!id || !Number.isFinite(version) || version <= 0) return null;
  const title = data?.title?.trim() || t("Без названия");
  // Токен handoff Фабрика пока не проверяет (verify_handoff — в 1б); показываем только то, что вернул сервер этой вкладке
  const handoff = readHandoff(id, version, handoffToken(hash));

  return (
    <section aria-label={t("Объект для заказа")} className="mx-auto mb-4 max-w-2xl rounded-2xl bg-panel p-3 ring-1 ring-line/70">
    <div className="flex items-center gap-4">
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
    </div>
    {handoff && (
      <p data-testid="handoff-done" className="mt-3 flex items-start gap-2 text-sm text-ink-2">
        <ShieldCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-success" strokeWidth={1.8} />
        {t("Модель передана на Фабрику с паспортом изделия.")}
      </p>
    )}
    {handoff?.export.export_review_required && (
      <div role="note" data-testid="export-review" className="mt-3 flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2.5 text-sm text-ink">
        <ShieldAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-warning" strokeWidth={1.8} />
        <div>
          <p className="font-medium">{t("Потребуется решение экспортного контроля при отправке заказа")}</p>
          <p className="mt-0.5 text-ink-2">{t("Изделие может относиться к контролируемой продукции. Решение принимают на шаге заказа; изготовление — только у российских производителей.")}</p>
        </div>
      </div>
    )}
    </section>
  );
}
