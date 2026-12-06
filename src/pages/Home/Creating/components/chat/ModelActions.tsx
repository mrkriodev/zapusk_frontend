import { Box, Factory, Store } from "lucide-react";
import { AccessSlot } from "../../../../../access/lazy";
import { Link } from "react-router-dom";
import { t } from "../../../../../i18n/i18n";
import { requireAuth } from "../../../../../auth/guard";
import { rememberPublishIntent } from "../../../../../modelplace/listingStore";

const base = "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent";

/** Кнопки из дизайна в шапке чата с готовой моделью. «Студия» пока неактивна (раздела нет). */
export default function ModelActions({ conversationId, version }: { conversationId: string; version: number }) {
  // T151-11: Фабрика получает объект и версию модели — как из «Мои объекты» (/factory?object=…&version=…)
  const factoryHref = `/factory?object=${encodeURIComponent(conversationId)}&version=${version}`;
  // T132: на FREE Фабрика и публикация ведут на страницу тарифа (ленивый чанк подменяет кнопки)
  return (
    <AccessSlot ui="actions" factoryHref={factoryHref}><div className="flex shrink-0 items-center gap-1.5">
      <Link to={factoryHref} onClick={(e) => requireAuth("factory", null, factoryHref) || e.preventDefault()} title={t("Изготовить деталь")} className={`${base} bg-accent-strong text-white hover:bg-accent-strong-hover active:bg-accent-strong-active`}>
        <Factory className="h-4 w-4" strokeWidth={1.7} />
        <span className="hidden md:inline">{t("Изготовить деталь")}</span>
      </Link>
      <Link to="/modelplace" onClick={(e) => requireAuth("publish", null, "/profile") || (rememberPublishIntent(conversationId), e.preventDefault())} title={t("Опубликовать в Моделплейсе")} className={`${base} bg-panel-2 text-ink hover:bg-panel-3`}>
        <Store className="h-4 w-4" strokeWidth={1.7} />
        <span className="hidden xl:inline">{t("Опубликовать в Моделплейсе")}</span>
      </Link>
      {/* Студии пока нет: кнопка видна, но неактивна, чтобы не уводить на заглушку */}
      <span
        role="button"
        aria-disabled="true"
        tabIndex={0}
        title={t("Открыть в студии — скоро")}
        aria-label={t("Открыть в студии — скоро")}
        className={`${base} cursor-not-allowed bg-panel-2 text-muted opacity-60`}
      >
        <Box className="h-4 w-4" strokeWidth={1.7} />
        <span className="hidden xl:inline">{t("Открыть в студии")}</span>
        <span className="hidden rounded-full bg-panel-3 px-1.5 py-px text-[11px] font-medium xl:inline">{t("скоро")}</span>
      </span>
    </div></AccessSlot>
  );
}
