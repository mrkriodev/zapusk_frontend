import { ArrowRight, Building2 } from "lucide-react";
import { reachGoal } from "../../analytics/metrika";
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/authStore";
import { t } from "../../i18n/i18n";
import { useGetMyOrgsQuery } from "../../api/repository/FactoryApi";
import { StatusPill } from "./shared";

/** Блок на странице «Фабрика»: стать фабрикантом или перейти в кабинет */
export default function VendorEntry() {
  const { user } = useAuth();
  const { data: orgs } = useGetMyOrgsQuery(undefined, { skip: !user });
  const org = orgs?.[0];
  return (
    <section aria-label={t("Для производств")} className="mx-auto mb-4 flex max-w-2xl flex-col gap-3 rounded-2xl bg-panel p-4 ring-1 ring-line/70 sm:flex-row sm:items-center">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-text"><Building2 className="h-5 w-5" strokeWidth={1.7} /></span>
      <div className="min-w-0 flex-1">
        {org ? (
          <>
            <p className="flex flex-wrap items-center gap-2 text-[15px] font-medium text-ink">
              <span className="min-w-0 [overflow-wrap:anywhere]">{org.short_name || org.legal_name}</span>
              <StatusPill status={org.status} />
            </p>
            <p className="mt-0.5 text-sm text-muted">{t("Кабинет фабриканта: компания, сотрудники и паспорт возможностей.")}</p>
          </>
        ) : (
          <>
            <p className="text-[15px] font-medium text-ink">{t("У вас есть производство?")}</p>
            <p className="mt-0.5 text-sm text-muted">{t("Подключите организацию: после проверки платформа будет присылать запросы цен по вашим технологиям.")}</p>
          </>
        )}
      </div>
      <Link to={org ? `/factory/vendor?org=${org.id}` : "/factory/join"} onClick={org ? undefined : () => reachGoal("factory_join_click", { from: "factory_entry" })} className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-accent-strong px-4 text-sm font-medium text-white hover:bg-accent-strong-hover active:bg-accent-strong-active">
        {org ? t("Кабинет фабриканта") : t("Стать фабрикантом")}
        <ArrowRight className="h-4 w-4" />
      </Link>
    </section>
  );
}
