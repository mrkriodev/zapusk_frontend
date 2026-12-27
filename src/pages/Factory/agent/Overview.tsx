import type { ReactNode } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, FileSpreadsheet } from "lucide-react";
import { Link } from "react-router-dom";
import { getLocale, t } from "../../../i18n/i18n";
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

/** Виды фактов в единственном числе — как их пишет сервер в «Истёк срок: …» */
const EXPIRED_WHAT = ["Машина", "Материал", "Ограничение", "Допуск", "Постобработка", "Контроль", "Ставка", "Срок"];

function missingText(m: MissingItem, proc: (code: string) => string) {
  let base: string;
  if (m.code === "passport_conflict") {
    // Текст сервера: «Расхождение с паспортом: envelope_mm.z» — поле переводим подписью
    const field = (m.text ?? "").split(":").slice(1).join(":").trim();
    base = t("Расхождение с паспортом: {field}", { field: field ? editLabel(field.split(".")) : "—" });
  } else if (m.code === "expired") {
    // Текст сервера: «Истёк срок: материал» — вид факта переводим подписью
    const what = (m.text ?? "").split(":").slice(1).join(":").trim().toLowerCase();
    const one = EXPIRED_WHAT.find((x) => x.toLowerCase() === what);
    base = one ? t("Истёк срок: {what}", { what: t(one).toLowerCase() }) : t(m.text ?? "Истёк срок");
  } else if (MISSING_TEXT[m.code]) {
    base = t(MISSING_TEXT[m.code]);
  } else {
    base = m.text ? t(m.text) : t("Не хватает данных для оценки");
  }
  return m.process_code ? `${proc(m.process_code)}: ${base}` : base;
}

export default function Overview({ org, agent, go }: { org: Org; agent: Agent; go: (s: AgentTab, extra?: Record<string, string>) => void }) {
  const { data: catalog } = useGetFactoryCatalogQuery();
  const proc = (code: string) => cname(catalog?.processes.find((p) => p.code === code), code);
  const m = agent.metrics;
  const f = agent.freshness;
  const expired = f.expired ?? (f.expired_certificates ?? 0) + (f.expired_rates ?? 0);
  const expiring = f.expiring_14d ?? 0;
  const src = agent.counts.sources;
  const facts = agent.counts.facts;
  // weight 1 — «улучшит точность»; 2 и 0 (расхождения, истёкшие сроки, пустой паспорт) — нужно для оценки
  const isExtra = (x: MissingItem) => x.weight === 1;
  const required = agent.missing.filter((x) => !isExtra(x));
  const recommended = agent.missing.filter(isExtra);

  const action = (x: MissingItem) => {
    const cls = "inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-medium text-accent hover:underline";
    if (x.where === "template" || x.template) {
      const tp = TEMPLATES.find((tt) => tt.id === x.template);
      return (
        <button type="button" className={cls} onClick={() => go("sources", x.template ? { template: x.template } : {})}>
          <FileSpreadsheet className="h-4 w-4" />
          {tp ? t("Шаблон «{name}»", { name: t(tp.label) }) : t("К источникам")}
        </button>
      );
    }
    if (x.where === "facts") {
      const filter = x.code === "passport_conflict" ? "conflicts" : x.code === "expired" ? "expired" : "pending";
      return <button type="button" className={cls} onClick={() => go("facts", { filter })}>{t("К фактам")}<ArrowRight className="h-4 w-4" /></button>;
    }
    if (x.where === "passport" || x.capability_id) {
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
          value={
            expired > 0 ? <span className="text-warning">{t("{n} просрочено", { n: String(expired) })}</span>
            : expiring > 0 ? <span className="text-warning" title={t("Истекают за 14 дней: {n}", { n: String(expiring) })}>{t("Скоро истечёт: {n}", { n: String(expiring) })}</span>
            : <span className="text-success">{t("Всё в сроке")}</span>
          }
          hint={
            <>
              {f.expired_certificates > 0 && <>{t("Сертификатов: {n}", { n: String(f.expired_certificates) })} · </>}
              {f.expired_rates > 0 && <>{t("Ставок: {n}", { n: String(f.expired_rates) })} · </>}
              {expired > 0 && expiring > 0 && <>{t("Истекают за 14 дней: {n}", { n: String(expiring) })} · </>}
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
                          <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${isExtra(x) ? "bg-subtle" : "bg-warning"}`} aria-hidden />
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

      {(m.hit_at_k != null || m.mrr != null) && (
        <Panel title={t("Проверка поиска по ядру")}>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
            {[
              [t("Нашёл нужный фрагмент"), pct(m.hit_at_k), t("в первых {k} результатах", { k: String(m.eval_top_k ?? 5) })],
              // MRR — метрика для админки; владельцу — место нужного фрагмента в выдаче (≈ 1 / MRR)
              [t("Средняя позиция"), m.mrr ? (1 / m.mrr).toLocaleString(getLocale(), { maximumFractionDigits: 1 }) : "—", m.mrr && 1 / m.mrr < 1.5 ? t("нужный фрагмент первый") : t("место нужного фрагмента в выдаче")],
              [t("Тестовых заказов"), num(m.synthetic_orders ?? null), t("собраны из паспорта")],
              [t("Пересчитано"), fmtDate(m.computed_at), t("после каждого изменения ядра")],
            ].map(([k, v, h]) => (
              <div key={k} className="min-w-0">
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="mt-0.5 text-lg font-medium tabular-nums text-ink">{v}</dd>
                <dd className="text-xs text-muted [overflow-wrap:anywhere]">{h}</dd>
              </div>
            ))}
          </dl>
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
