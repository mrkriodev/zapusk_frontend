import { Activity, Database, History, ListChecks, Settings2 } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { t } from "../../../i18n/i18n";
import { errorDetail } from "../../../api/repository/FactoryApi";
import { useGetFabAgentQuery } from "../../../api/repository/FactoryAgentApi";
import type { Org } from "../../../types/apiTypes/FactoryTypes";
import { fmtDate } from "../util";
import { Notice, Pill } from "../ui";
import { AGENT_ORG_STATUSES, AGENT_STATUS, agentCan, agentErrorText } from "./agent";
import Overview from "./Overview";
import Sources from "./Sources";
import Facts from "./Facts";
import AgentSettings from "./Settings";
import Journal from "./Journal";

const AGENT_TABS = [
  { id: "overview", label: "Обзор", icon: Activity },
  { id: "sources", label: "Источники", icon: Database },
  { id: "facts", label: "Факты", icon: ListChecks },
  { id: "settings", label: "Настройки", icon: Settings2 },
  // журнал — владельцу и менеджеру (право journal)
  { id: "journal", label: "Журнал", icon: History },
] as const;
export type AgentTab = (typeof AGENT_TABS)[number]["id"];

/** Раздел «Агент» кабинета фабриканта (/factory/vendor/agent), часть 1г-1 */
export default function AgentSection({ org }: { org: Org }) {
  const [params, setParams] = useSearchParams();
  // ?sec= — наш параметр; ?tab= — так ведут ссылки из уведомлений агента (/factory/vendor/agent?org=…&tab=sources)
  const want = params.get("sec") ?? params.get("tab");
  const sec = (AGENT_TABS.find((x) => x.id === want)?.id ?? "overview") as AgentTab;
  const allowed = AGENT_ORG_STATUSES.includes(org.status);
  const { data: agent, isLoading, error } = useGetFabAgentQuery(org.id, { skip: !allowed, pollingInterval: 15_000, skipPollingIfUnfocused: true });
  const go = (s: AgentTab, extra: Record<string, string> = {}) => setParams({ org: org.id, ...(s === "overview" ? {} : { sec: s }), ...extra });

  if (!allowed) {
    return (
      <Notice tone="info" title={t("Агент станет доступен после проверки организации")}>
        {t("Агент изучает паспорт возможностей, паспорта машин, сертификаты и ставки и собирает из них персональное ядро знаний организации. Подключить его можно, когда платформа одобрит заявку.")}
      </Notice>
    );
  }
  if (isLoading) return <p className="py-10 text-center text-sm text-muted">{t("Загружаем…")}</p>;
  if (error || !agent) return <Notice tone="danger">{agentErrorText(errorDetail(error).code)}</Notice>;

  const journal = agentCan(agent, org.my_role, "journal");
  const tabs = AGENT_TABS.filter((x) => x.id !== "journal" || journal);
  const st = AGENT_STATUS[agent.status] ?? AGENT_STATUS.off;
  const pending = agent.counts.facts_pending ?? agent.counts.facts.proposed ?? 0;

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-panel p-4 ring-1 ring-line/70 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[17px] font-medium tracking-tight text-ink">{t("Агент фабриканта")}</h2>
              <Pill tone={st.tone}>{t(st.label)}</Pill>
            </div>
            <p className="mt-1 max-w-2xl text-sm text-ink-2">{t(st.hint)}</p>
          </div>
          <dl className="grid shrink-0 grid-cols-2 gap-x-5 gap-y-1 text-sm sm:text-right">
            <dt className="text-muted">{t("Версия ядра")}</dt>
            <dd className="tabular-nums text-ink">{agent.kb_version}</dd>
            <dt className="text-muted">{t("Изменено")}</dt>
            <dd className="text-ink">{fmtDate(agent.freshness.last_change_at)}</dd>
          </dl>
        </div>
        {org.status === "closing" && (
          <div className="mt-3">
            <Notice tone="warning">{t("Организация выходит из платформы: агент остановлен, данные агента будут удалены {date}.", { date: fmtDate(agent.data_purge_due_at ?? org.data_purge_due_at) })}</Notice>
          </div>
        )}
      </section>

      <div role="tablist" aria-label={t("Разделы агента")} className={`grid border-b border-line sm:flex sm:gap-1 ${tabs.length === 5 ? "grid-cols-5" : "grid-cols-4"}`}>
        {tabs.map((x) => (
          <button
            key={x.id}
            role="tab"
            type="button"
            aria-selected={sec === x.id}
            onClick={() => go(x.id)}
            className={`-mb-px flex min-w-0 flex-col items-center gap-1 whitespace-nowrap border-b-2 px-1 py-2 text-xs transition-colors sm:flex-row sm:gap-1.5 sm:px-3 sm:py-2.5 sm:text-sm ${sec === x.id ? "border-accent font-medium text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}
          >
            <x.icon className="h-4 w-4 shrink-0" strokeWidth={1.8} />
            <span className="flex items-center gap-1">
              {t(x.label)}
              {x.id === "facts" && pending > 0 && <span className="rounded-full bg-warning-soft px-1.5 text-[11px] font-semibold tabular-nums text-warning">{pending}</span>}
              {x.id === "sources" && (agent.counts.sources.failed ?? 0) > 0 && <span className="rounded-full bg-danger-soft px-1.5 text-[11px] font-semibold tabular-nums text-danger">{agent.counts.sources.failed}</span>}
            </span>
          </button>
        ))}
      </div>

      {sec === "overview" && <Overview org={org} agent={agent} go={go} />}
      {sec === "sources" && <Sources org={org} agent={agent} />}
      {sec === "facts" && <Facts org={org} agent={agent} />}
      {sec === "settings" && <AgentSettings org={org} agent={agent} />}
      {sec === "journal" && (journal ? <Journal org={org} agent={agent} /> : <Notice tone="info">{t("Журнал агента видят владелец и менеджер организации.")}</Notice>)}
    </div>
  );
}
