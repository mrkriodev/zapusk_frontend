import type { ReactNode } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, FileSpreadsheet } from "lucide-react";
import { Link } from "react-router-dom";
import { t } from "../../../i18n/i18n";
import type { Org } from "../../../types/apiTypes/FactoryTypes";
import type { Agent, MissingItem } from "../../../types/apiTypes/FactoryAgentTypes";
import { useGetFactoryCatalogQuery } from "../../../api/repository/FactoryApi";
import { cname } from "../factory";
import { fmtDate } from "../util";
import { Panel } from "../ui";
import { MISSING_TEXT, TEMPLATES, bytes, num, pct } from "./agent";
import type { AgentTab } from "./AgentSection";
import { editLabel } from "./factValue";

export function Meter({ value, tone }: { value: number | null | undefined; tone?: "accent" | "success" | "warning" | "danger" }) {
  const v = Math.max(0, Math.min(1, value ?? 0));
  const auto = value == null ? "bg-subtle" : v >= 0.8 ? "bg-success" : v >= 0.5 ? "bg-accent" : "bg-warning";
  const bg = tone ? { accent: "bg-accent", success: "bg-success", warning: "bg-warning", danger: "bg-danger" }[tone] : auto;
  return (
    <div className="h-2 overflow-hidden rounded-full bg-panel-2" aria-hidden>
      <div className={`h-full rounded-full ${bg} transition-[width] duration-300`} style={{ width: `${v * 100}%` }} />
    </div>
  );
}

function Tile({ label, value, hint, children, warn }: { label: string; value: ReactNode; hint?: ReactNode; children?: ReactNode; warn?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-2xl bg-card p-4 ring-1 ring-line/70">
      <div className="flex items-center gap-1.5 text-sm text-muted">
        {warn && <AlertTriangle className="h-4 w-4 shrink-0 text-warning" strokeWidth={1.8} />}
        <span className="min-w-0">{label}</span>
      </div>
      <div className="text-[26px] font-medium leading-none tracking-tight tabular-nums text-ink">{value}</div>
      {children}
      {hint && <p className="text-xs leading-relaxed text-muted">{hint}</p>}
    </div>
  );
}

function missingText(m: MissingItem, proc: (code: string) => string) {
  const tpl = MISSING_TEXT[m.code];
  const base = tpl
    ? t(tpl, { machine: m.machine ?? "", material: m.material ?? m.field ?? "", field: m.field ? editLabel(m.field.split(".")) : "", count: String(m.count ?? "") })
    : (m.text || t("Не хватает данных для оценки"));
  return m.process_code ? `${proc(m.process_code)}: ${base}` : base;
}

export default function Overview({ org, agent, go }: { org: Org; agent: Agent; go: (s: AgentTab, extra?: Record<string, string>) => void }) {
  const { data: catalog } = useGetFactoryCatalogQuery();
  const proc = (code: string) => cname(catalog?.processes.find((p) => p.code === code), code);
  const m = agent.metrics;
  const f = agent.freshness;
  const expired = (f.expired_certificates ?? 0) + (f.expired_rates ?? 0);
  const src = agent.counts.sources;
  const facts = agent.counts.facts;
  const required = agent.missing.filter((x) => x.severity !== "recommended");
  const recommended = agent.missing.filter((x) => x.severity === "recommended");

  const action = (x: MissingItem) => {
    const cls = "inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-medium text-accent hover:underline";
    if (x.target === "template" || x.template) {
      const tp = TEMPLATES.find((tt) => tt.id === x.template);
      return (
        <button type="button" className={cls} onClick={() => go("sources", x.template ? { template: x.template } : {})}>
          <FileSpreadsheet className="h-4 w-4" />
          {tp ? t("Шаблон «{name}»", { name: t(tp.label) }) : t("К источникам")}
        </button>
      );
    }
    if (x.target === "facts" || x.code === "facts_pending" || x.code === "passport_conflict") {
      return <button type="button" className={cls} onClick={() => go("facts", { filter: x.code === "passport_conflict" ? "conflicts" : "pending" })}>{t("К фактам")}<ArrowRight className="h-4 w-4" /></button>;
    }
    if (x.target === "passport" || x.capability_id) {
      return <Link className={cls} to={`/factory/vendor?org=${org.id}&tab=passport`}>{t("В паспорт")}<ArrowRight className="h-4 w-4" /></Link>;
    }
    return <button type="button" className={cls} onClick={() => go("sources")}>{t("К источникам")}<ArrowRight className="h-4 w-4" /></button>;
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile label={t("Полнота паспорта")} value={pct(m.completeness)} hint={t("Сколько данных, нужных для оценки заказа, уже заполнено")}>
          <Meter value={m.completeness} />
        </Tile>
        <Tile
          label={t("Покрытие")}
          value={pct(m.coverage)}
          hint={m.coverage_basis === "requests" ? t("Доля запросов за 30 дней, по которым агент смог бы дать вердикт") : t("Пока запросов нет — по тестовым заказам, собранным из паспорта")}
        >
          <Meter value={m.coverage} />
        </Tile>
        <Tile
          label={t("Свежесть")}
          warn={expired > 0}
          value={expired > 0 ? <span className="text-warning">{t("{n} просрочено", { n: String(expired) })}</span> : <span className="text-success">{t("Всё в сроке")}</span>}
          hint={
            <>
              {f.expired_certificates > 0 && <>{t("Сертификатов: {n}", { n: String(f.expired_certificates) })} · </>}
              {f.expired_rates > 0 && <>{t("Ставок: {n}", { n: String(f.expired_rates) })} · </>}
              {(f.expiring_14d ?? 0) > 0 && <>{t("Истекают за 14 дней: {n}", { n: String(f.expiring_14d) })} · </>}
              {t("Ядро изменено {date}", { date: fmtDate(f.last_change_at) })}
            </>
          }
        />
      </div>

      <Panel title={t("Чего не хватает")}>
        {agent.missing.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-success"><CheckCircle2 className="h-4 w-4" />{t("Данных достаточно для оценки заказов по технологиям из паспорта.")}</p>
        ) : (
          <div className="space-y-4">
            {[
              [t("Нужно для оценки"), required],
              [t("Улучшит точность"), recommended],
            ].map(([title, items]) =>
              (items as MissingItem[]).length ? (
                <div key={title as string}>
                  <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{title as string}</p>
                  <ul className="divide-y divide-line/70 overflow-hidden rounded-2xl bg-card ring-1 ring-line/70">
                    {(items as MissingItem[]).map((x, i) => (
                      <li key={`${x.code}-${i}`} className="flex flex-col gap-1.5 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-4">
                        <span className="flex min-w-0 items-start gap-2 text-sm text-ink">
                          <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${x.severity === "recommended" ? "bg-subtle" : "bg-warning"}`} aria-hidden />
                          <span className="min-w-0 [overflow-wrap:anywhere]">{missingText(x, proc)}</span>
                        </span>
                        <span className="pl-4 sm:pl-0">{action(x)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null,
            )}
          </div>
        )}
      </Panel>

      {!!agent.completeness_by_capability?.length && (
        <Panel title={t("Полнота по строкам паспорта")}>
          <ul className="space-y-3">
            {agent.completeness_by_capability.map((c) => (
              <li key={c.capability_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5">
                <span className="min-w-0 truncate text-sm text-ink" title={proc(c.process_code)}>{proc(c.process_code)}</span>
                <span className="text-sm tabular-nums text-ink-2">{pct(c.completeness)}</span>
                <div className="col-span-2"><Meter value={c.completeness} /></div>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title={t("Ядро знаний организации")}>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          {[
            [t("Источники"), num(src.active ?? 0), [src.processing || src.queued ? t("в обработке: {n}", { n: String((src.processing ?? 0) + (src.queued ?? 0)) }) : null, src.failed ? t("ошибок: {n}", { n: String(src.failed) }) : null].filter(Boolean).join(" · ") || t("активных")],
            [t("Факты"), num((facts.confirmed ?? 0) + (facts.passport ?? 0)), (facts.proposed ?? 0) > 0 ? t("ждут подтверждения: {n}", { n: String(facts.proposed) }) : t("подтверждённых и из паспорта")],
            [t("Фрагменты текста"), num(agent.counts.chunks), t("для поиска по документам")],
            [t("Место"), bytes(agent.storage_bytes), t("из {q}", { q: bytes(agent.quota_bytes) })],
          ].map(([k, v, h]) => (
            <div key={k} className="min-w-0">
              <dt className="text-xs text-muted">{k}</dt>
              <dd className="mt-0.5 text-lg font-medium tabular-nums text-ink">{v}</dd>
              <dd className="text-xs text-muted [overflow-wrap:anywhere]">{h}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs leading-relaxed text-muted">
          {t("Ядро видят только сотрудники вашей организации. Общий поиск платформы и другие фабриканты к нему доступа не имеют. Оценка запросов и качество оценок появятся, когда на платформе заработают заказы.")}
        </p>
      </Panel>
    </div>
  );
}
