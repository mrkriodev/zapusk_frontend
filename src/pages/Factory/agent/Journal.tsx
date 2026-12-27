import { useState } from "react";
import { History } from "lucide-react";
import { t } from "../../../i18n/i18n";
import { errorDetail } from "../../../api/repository/FactoryApi";
import { useGetFabActionsQuery } from "../../../api/repository/FactoryAgentApi";
import type { Org } from "../../../types/apiTypes/FactoryTypes";
import type { Agent, AgentActionEntry, FactType, ShareConsent, SourceKind } from "../../../types/apiTypes/FactoryAgentTypes";
import { fmtDateTime } from "../util";
import { Btn, Chip, Notice, Panel } from "../ui";
import { FACT_TYPE, SHARE_CONSENT, SOURCE_KIND, agentErrorText, bytes, num } from "./agent";

/** Подписи действий — как ACTION_LABELS сервера; неизвестное показываем подписью сервера */
const ACTION: Record<string, string> = {
  enabled: "Агент включён",
  disabled: "Агент выключен",
  settings_changed: "Настройки",
  mode_changed: "Режим",
  limit_changed: "Лимит",
  stopped: "Автоответ остановлен",
  source_uploaded: "Источник загружен",
  source_linked: "Документ подключён",
  source_replaced: "Источник заменён",
  source_removed: "Источник удалён",
  note_saved: "Текст «О производстве»",
  consent_changed: "Согласие на передачу",
  fact_added: "Факт добавлен",
  fact_confirmed: "Факт подтверждён",
  fact_rejected: "Факт отклонён",
  purge_requested: "Запрошено удаление данных",
  purge_scheduled: "Удаление данных по выходу",
  purged: "Данные удалены",
  exit_stop: "Агент остановлен: выход из платформы",
};

const DANGER = new Set(["purge_requested", "purge_scheduled", "purged", "exit_stop"]);

const GROUPS: { id: string; label: string; actions?: string }[] = [
  { id: "all", label: "Все" },
  { id: "agent", label: "Агент и настройки", actions: "enabled,disabled,settings_changed,mode_changed,limit_changed,stopped,exit_stop" },
  { id: "sources", label: "Источники", actions: "source_uploaded,source_linked,source_replaced,source_removed,note_saved,consent_changed" },
  { id: "facts", label: "Факты", actions: "fact_added,fact_confirmed,fact_rejected" },
  { id: "purge", label: "Удаление данных", actions: "purge_requested,purge_scheduled,purged" },
];

const TRIGGER: Record<string, string> = {
  owner: "по запросу владельца",
  admin: "администратор платформы",
  exit_due: "организация вышла из платформы",
};

const PAGE = 50;
const MAX = 200;

/** Подробности без содержимого: вид источника, тип факта, размер, что удалено */
function details(a: AgentActionEntry): string {
  const d = a.details ?? {};
  const out: string[] = [];
  if (typeof d.kind === "string") out.push(t(SOURCE_KIND[d.kind as SourceKind] ?? d.kind));
  if (typeof d.fact_type === "string") out.push(t(FACT_TYPE[d.fact_type as FactType] ?? d.fact_type));
  if (typeof d.size === "number") out.push(bytes(d.size));
  if (typeof d.chars === "number") out.push(t("{n} символов", { n: num(d.chars) }));
  if (typeof d.from === "string" && typeof d.to === "string")
    out.push(`${t(SHARE_CONSENT[d.from as ShareConsent] ?? d.from)} → ${t(SHARE_CONSENT[d.to as ShareConsent] ?? d.to)}`);
  if (typeof d.always_receive_rfq === "boolean") out.push(d.always_receive_rfq ? t("получать все запросы: да") : t("получать все запросы: нет"));
  if (typeof d.trigger === "string" && TRIGGER[d.trigger]) out.push(t(TRIGGER[d.trigger]));
  if (a.action === "purged" && typeof d.sources === "number")
    out.push(t("удалено: источников {s}, фактов {f}, фрагментов {p}", { s: num(d.sources), f: num(d.facts as number), p: num(d.points as number) }));
  return out.join(" · ");
}

export default function Journal({ org }: { org: Org; agent: Agent }) {
  const [group, setGroup] = useState("all");
  const [limit, setLimit] = useState(PAGE);
  const action = GROUPS.find((g) => g.id === group)?.actions;
  const { data, isLoading, isFetching, error } = useGetFabActionsQuery({ org: org.id, action, limit });
  const items = data?.items ?? [];
  const total = data?.total ?? 0;

  return (
    <Panel title={t("Журнал действий")}>
      <p className="text-sm text-ink-2">{t("Кто и когда менял агента, источники и факты. Содержимое документов и значения ставок в журнал не попадают; после удаления данных агента журнал сохраняется.")}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {GROUPS.map((g) => (
          <Chip key={g.id} active={group === g.id} onClick={() => { setGroup(g.id); setLimit(PAGE); }}>{t(g.label)}</Chip>
        ))}
      </div>
      <div className="mt-3">
        {isLoading ? (
          <p className="py-6 text-center text-sm text-muted">{t("Загружаем…")}</p>
        ) : error ? (
          <Notice tone="danger">{agentErrorText(errorDetail(error).code)}</Notice>
        ) : items.length === 0 ? (
          <p className="flex items-center justify-center gap-2 py-6 text-sm text-muted"><History className="h-4 w-4" />{t("Записей пока нет.")}</p>
        ) : (
          <ol className="divide-y divide-line rounded-2xl bg-card ring-1 ring-line">
            {items.map((a) => {
              const extra = details(a);
              return (
                <li key={a.id} className="flex flex-col gap-0.5 px-3 py-2.5 sm:flex-row sm:items-baseline sm:gap-4">
                  <time dateTime={a.at} className="shrink-0 text-xs tabular-nums text-muted sm:w-36">{fmtDateTime(a.at)}</time>
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm font-medium ${DANGER.has(a.action) ? "text-danger" : "text-ink"}`}>{t(ACTION[a.action] ?? a.action_label ?? a.action)}</p>
                    {extra && <p className="text-xs text-ink-2 [overflow-wrap:anywhere]">{extra}</p>}
                  </div>
                  <p className="shrink-0 text-xs text-ink-2 sm:max-w-[40%] sm:truncate sm:text-right">{a.actor?.name || t("Система")}</p>
                </li>
              );
            })}
          </ol>
        )}
      </div>
      {items.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span>{t("Показано {n} из {total}", { n: num(items.length), total: num(total) })}</span>
          {items.length < total && limit < MAX && (
            <Btn size="sm" variant="ghost" disabled={isFetching} onClick={() => setLimit((l) => Math.min(MAX, l + PAGE))}>{t("Показать ещё")}</Btn>
          )}
        </div>
      )}
    </Panel>
  );
}
