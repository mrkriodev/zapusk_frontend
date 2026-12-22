import { useMemo, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AlertTriangle, Ban, Box, Cpu, Info, Sparkles } from "lucide-react";
import { ACCOUNT_H1, ACCOUNT_INTRO } from "../../components/pageLayout";
import Layout from "../../components/Layout";
import { useAuth } from "../../auth/authStore";
import { getLocale, t } from "../../i18n/i18n";
import { useGetAccountPlansQuery, useGetAccountUsageQuery } from "../../api/repository/BillingApi";
import type { AccountUsage, LimitState, UsageDay } from "../../types/apiTypes/BillingTypes";
import { mergePricing, resolveCurrentPlanId, vatPct } from "../../pricing/catalog";
import PricingSection, { PaySoon } from "./PricingSection";
import PayButton from "../../billing/PayButton";
import SubscriptionPanel from "./SubscriptionPanel";
import { compact, fmt } from "../../pricing/format";

// T133: тариф, лимиты и использование; сравнение FREE и платного.
// Оплата — только при VITE_BILLING_ENABLED=1 и включённом BILLING_ENABLED на сервере, иначе «Оплата скоро».
// T179: оплата через СБП Газпромбанка — PayButton (окно оформления → /billing/pay/:id), блок «Подписка и оплата».
const BILLING_FLAG = import.meta.env.VITE_BILLING_ENABLED === "1";
const CHART_DAYS = 14;

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(getLocale(), { day: "numeric", month: "short", timeZone: "UTC" });

/** Последние CHART_DAYS дней, включая сегодня (UTC); дни без вызовов — нули */
function fillDays(days: UsageDay[], now = new Date()): UsageDay[] {
  const by = new Map(days.map((d) => [d.day, d]));
  const out: UsageDay[] = [];
  for (let i = CHART_DAYS - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    const key = d.toISOString().slice(0, 10);
    out.push(by.get(key) ?? { day: key, tokens_in: 0, tokens_out: 0, calls: 0 });
  }
  return out;
}

/** Состояние лимита: с сервера (state), иначе по порогам тарифа */
function limitState(u: AccountUsage, key: "generations" | "llm_tokens"): LimitState {
  const server = u.state?.[key];
  if (server) return server;
  const p = u.percent[key];
  const th = u.thresholds ?? { warn_pct: null, stop_pct: 100 };
  if (p == null) return "ok";
  if (p >= th.stop_pct) return "stop";
  return th.warn_pct != null && p >= th.warn_pct ? "warn" : "ok";
}

function Meter({ icon: Icon, label, used, limit, percent, testId, state = "ok", format = fmt, left, note, details }: {
  icon: LucideIcon; label: string; used: number; limit?: number | null; percent?: number | null; testId: string;
  state?: LimitState; format?: (n: number) => string;
  /** Остаток от сервера (remaining, п. 7.5 оферты); нет — считаем limit − used */
  left?: number | null;
  /** Подпись под шкалой, например «общие для команды» */
  note?: string;
  /** Подробности этого лимита — отдельной строкой под линией внутри карточки (сверх лимита, разбивка токенов) */
  details?: ReactNode;
}) {
  // Сверх лимита тарифа (например, приветственные генерации или пока не действующие ограничения):
  // полоса полная, без «500 %»; отдельно — сколько по тарифу и сколько сверх него
  const over = limit ? Math.max(0, used - limit) : 0;
  const pct = over > 0 ? 100 : Math.min(100, Math.max(0, percent ?? 0));
  // Цвет — только при действующих ограничениях (enforce); иначе расход информативный
  const tone = state === "stop" ? "bg-danger" : state === "warn" ? "bg-warning" : "bg-accent-strong";
  const footLeft = over > 0 ? t("по тарифу {n}", { n: format(limit ?? 0) })
    : t("использовано {p}%", { p: (percent ?? 0).toLocaleString(getLocale(), { maximumFractionDigits: 1 }) });
  const footRight = over > 0 ? t("сверх тарифа {n}", { n: format(over) }) : t("осталось {n}", { n: format(left ?? Math.max(0, (limit ?? 0) - used)) });
  return (
    <div data-testid={testId} data-state={state} data-over={over > 0 ? "" : undefined} className="min-w-0 rounded-2xl bg-panel p-4 ring-1 ring-line/70">
      <span className="flex items-center gap-2 text-sm text-muted">
        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.8} />
        <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
      </span>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5">
        <span className="text-2xl font-semibold tracking-tight text-ink">{format(used)}</span>
        {!limit ? <span className="text-sm text-muted">{t("без лимита")}</span>
          : over > 0 ? <span data-testid={`${testId}-total`} className="text-sm text-muted">{t("всего, лимит тарифа {n}", { n: format(limit) })}</span>
          : <span className="text-sm text-muted">{t("из {n}", { n: format(limit) })}</span>}
      </p>
      {limit ? (
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-panel-3" role="progressbar" aria-label={label}
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-valuetext={`${footLeft}, ${footRight}`}>
          <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
        </div>
      ) : null}
      {limit ? (
        <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-muted">
          <span data-testid={`${testId}-used`}>{footLeft}</span>
          {/* T179: остаток квоты (п. 7.5 оферты); сверх лимита — сколько сверх тарифа */}
          <span data-testid={over > 0 ? `${testId}-over` : `${testId}-left`}>{footRight}</span>
        </p>
      ) : null}
      {note && <p data-testid={`${testId}-note`} className="mt-1 text-xs text-muted">{note}</p>}
      {details && <div className="mt-3 border-t border-line pt-3 text-xs leading-relaxed text-muted">{details}</div>}
    </div>
  );
}

function DailyTokens({ days }: { days: UsageDay[] }) {
  const filled = useMemo(() => fillDays(days), [days]);
  const max = Math.max(1, ...filled.map((d) => d.tokens_in + d.tokens_out));
  return (
    <section data-testid="plan-daily" aria-label={t("Токены по дням")} className="mt-3 rounded-2xl bg-panel p-4 ring-1 ring-line/70">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium text-ink">{t("Токены по дням")}</h3>
        <span className="text-xs text-muted">{t("последние {n} дней", { n: CHART_DAYS })}</span>
      </div>
      <ol className="mt-3 flex h-24 items-end gap-1">
        {filled.map((d) => {
          const total = d.tokens_in + d.tokens_out;
          return (
            <li key={d.day} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${shortDate(d.day)}: ${fmt(total)}`}>
              <span className={`block w-full rounded-t ${total ? "bg-accent-strong/80" : "bg-panel-3"}`}
                style={{ height: total ? `${Math.max(4, (100 * total) / max)}%` : "4%" }} />
            </li>
          );
        })}
      </ol>
      <div className="mt-1.5 flex justify-between text-[11px] text-muted">
        <span>{shortDate(filled[0].day)}</span>
        <span>{shortDate(filled[filled.length - 1].day)}</span>
      </div>
    </section>
  );
}

const LIMIT_NAMES: Record<"generations" | "llm_tokens", string> = { generations: "генераций моделей", llm_tokens: "токенов ИИ-инженера" };

/** Плашки 80 % и 100 % — только когда лимиты действуют (enforce, T132) */
function LimitNotice({ u }: { u: AccountUsage }) {
  if (!u.enforce) {
    return <p data-testid="plan-not-enforced" className="mt-3 flex items-center gap-1.5 text-xs text-muted"><Info className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />{t("Ограничения пока не действуют")}</p>;
  }
  const keys = ["generations", "llm_tokens"] as const;
  const stop = keys.filter((k) => limitState(u, k) === "stop");
  const warn = keys.filter((k) => limitState(u, k) === "warn");
  const end = new Date(new Date(u.period.end).getTime() - 1).toISOString();
  const names = (ks: readonly ("generations" | "llm_tokens")[]) => ks.map((k) => t(LIMIT_NAMES[k])).join(t(" и "));
  if (stop.length) {
    return (
      <div role="alert" data-testid="plan-limit-stop" className="mt-4 flex items-start gap-3 rounded-2xl bg-danger-soft p-4 text-sm text-ink ring-1 ring-danger/30">
        <Ban className="mt-0.5 h-5 w-5 shrink-0 text-danger" strokeWidth={1.7} />
        <div className="min-w-0">
          <p className="font-medium">{t("Лимит исчерпан")}</p>
          <p className="mt-1 text-ink-2">{t("Лимит {what} на этот период закончился. Новый период начнётся {date}", { what: names(stop), date: shortDate(u.period.end) })}</p>
        </div>
      </div>
    );
  }
  if (warn.length) {
    const p = Math.max(...warn.map((k) => u.percent[k] ?? 0));
    return (
      <div role="status" data-testid="plan-limit-warn" className="mt-4 flex items-start gap-3 rounded-2xl bg-warning-soft p-4 text-sm text-ink ring-1 ring-warning/30">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" strokeWidth={1.7} />
        <div className="min-w-0">
          <p className="font-medium">{t("Лимит скоро закончится")}</p>
          <p className="mt-1 text-ink-2">{t("Использовано {p}% лимита {what}. Период действует до {date}", { p: p.toLocaleString(getLocale(), { maximumFractionDigits: 1 }), what: names(warn), date: shortDate(end) })}</p>
        </div>
      </div>
    );
  }
  return null;
}

function PeriodLine({ u }: { u: AccountUsage }) {
  const end = new Date(new Date(u.period.end).getTime() - 1).toISOString();
  const range = `${shortDate(u.period.start)} — ${shortDate(end)}`;
  return (
    <p className="mt-1 text-sm text-muted">
      {u.period.basis === "paid_period" ? t("Оплаченный период: {range}", { range }) : t("Лимиты за календарный месяц: {range}", { range })}
    </p>
  );
}

export default function PlanPage() {
  const { token } = useAuth();
  const usage = useGetAccountUsageQuery(30);
  const plans = useGetAccountPlansQuery();
  const u = usage.data;
  const p = plans.data;
  const loading = usage.isLoading || plans.isLoading;
  const error = usage.isError || plans.isError;
  // Каталог: конфиг src/pricing/catalog.ts + цены и лимиты сервера для тех же id
  const pricing = useMemo(() => mergePricing(p), [p]);
  const currentId = u
    ? resolveCurrentPlanId(u.plan, u.paid, p)
    : resolveCurrentPlanId(p?.current, p?.plans.find((x) => x.id === p?.current)?.paid, p);

  return (
    <Layout liftContent={false}>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <h1 className={ACCOUNT_H1}>{t("Тарифный план")}</h1>
          <p className={ACCOUNT_INTRO}>{t("Текущий тариф, лимиты и расход генераций и токенов ИИ-инженера.")}</p>

          {loading && <p className="mt-8 text-sm text-muted">{t("Загрузка…")}</p>}

          {error && !loading && (
            <div role="alert" data-testid="plan-error" className="mt-5 flex items-start gap-3 rounded-2xl bg-warning-soft p-4 text-sm text-ink ring-1 ring-warning/30">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" strokeWidth={1.7} />
              <div className="min-w-0">
                <p className="font-medium">{t("Не удалось загрузить тариф и использование")}</p>
                <button type="button" onClick={() => { usage.refetch(); plans.refetch(); }} className="mt-2 font-medium text-accent-text hover:underline">{t("Повторить")}</button>
              </div>
            </div>
          )}

          {u && (
            <section data-testid="plan-current" aria-label={t("Текущий тариф")} className="mt-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent-text"><Sparkles className="h-[18px] w-[18px]" strokeWidth={1.7} /></span>
                <h2 className="text-xl font-semibold tracking-tight text-ink">{t("Ваш тариф: {plan}", { plan: u.plan_title })}</h2>
              </div>
              <PeriodLine u={u} />
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Meter testId="plan-meter-generations" icon={Box} label={t("Генерации моделей")}
                  state={u.enforce ? limitState(u, "generations") : "ok"}
                  used={u.team?.generations_used ?? u.usage.generations} limit={u.team ? u.team.generations_limit : u.limits.generations}
                  percent={u.percent.generations} left={u.remaining?.generations}
                  note={u.team ? t("Общие для команды «Бюро»") : undefined}
                  details={u.bonus && (u.bonus.welcome_generations > 0 || u.bonus.extra_generations > 0) ? (
                    <p data-testid="plan-bonus">
                      {t("Доступно сверх тарифа: приветственных генераций {w}, из пакетов {e}", { w: fmt(u.bonus.welcome_generations), e: fmt(u.bonus.extra_generations) })}
                    </p>
                  ) : undefined} />
                {/* T179 (#160): у «Бюро» — общий расход токенов команды (team.*), остаток — remaining от сервера */}
                <Meter testId="plan-meter-tokens" icon={Cpu} label={t("Токены ИИ-инженера")} format={compact}
                  state={u.enforce ? limitState(u, "llm_tokens") : "ok"}
                  used={u.team?.llm_tokens_used ?? u.usage.llm_tokens}
                  limit={u.team && u.team.llm_tokens_limit !== undefined ? u.team.llm_tokens_limit : u.limits.llm_tokens}
                  percent={u.percent.llm_tokens} left={u.remaining?.llm_tokens}
                  note={u.team ? t("Общие для команды «Бюро»") : undefined}
                  details={<p data-testid="plan-tokens-split">{t("Запрос {i} · ответ {o} · вызовов модели {c}", { i: compact(u.usage.llm_tokens_in), o: compact(u.usage.llm_tokens_out), c: fmt(u.usage.llm_calls) })}</p>} />
              </div>
              <LimitNotice u={u} />
              {u.ai_engineer_available === false && (
                <p role="status" data-testid="plan-ai-unavailable" className="mt-3 rounded-2xl bg-warning-soft p-3 text-sm text-ink ring-1 ring-warning/30">
                  {t("Токены на этот период закончились: ИИ-инженер недоступен до начала следующего периода, остальные функции тарифа работают (п. 7.1 оферты).")}
                </p>
              )}
              <DailyTokens days={u.days} />
            </section>
          )}

          {p && BILLING_FLAG && p.billing_enabled && token && <SubscriptionPanel plans={p} usage={u} currentId={currentId} />}

          {p && (
            <PricingSection plans={pricing} currentId={currentId} vat={vatPct(p)}
              action={(plan) => plan.api ? <PayButton key={plan.id} plan={plan.id} /> : <PaySoon />} />
          )}
        </div>
      </main>
    </Layout>
  );
}
