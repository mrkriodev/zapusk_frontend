import { useMemo, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AlertTriangle, Ban, Box, Check, Clock, CreditCard, Cpu, Info, LogIn, Sparkles } from "lucide-react";
import Layout from "../../components/Layout";
import { authStore, useAuth } from "../../auth/authStore";
import { getLang, getLocale, t } from "../../i18n/i18n";
import {
  useCompleteMockPaymentMutation, useCreatePaymentMutation, useGetAccountPlansQuery, useGetAccountUsageQuery,
} from "../../api/repository/BillingApi";
import type { AccountUsage, LimitState, Payment, PlanInfo, UsageDay } from "../../types/apiTypes/BillingTypes";

// T133: тариф, лимиты и использование; сравнение FREE и платного.
// Оплата — только при VITE_BILLING_ENABLED=1 и включённом BILLING_ENABLED на сервере, иначе «Оплата скоро».
// Реального эквайринга нет: на сервере только мок-провайдер.
const BILLING_FLAG = import.meta.env.VITE_BILLING_ENABLED === "1";
const CHART_DAYS = 14;

const fmt = (n: number) => n.toLocaleString(getLocale());
const compact = (n: number) => new Intl.NumberFormat(getLocale(), { notation: "compact", maximumFractionDigits: 1 }).format(n);
const rub = (n: number) => t("{n} ₽", { n: fmt(n) });
const shortDate = (iso: string) => new Date(iso).toLocaleDateString(getLocale(), { day: "numeric", month: "short", timeZone: "UTC" });

// Склонение «генерация»: по-русски три формы, в en/zh — по правилам языка (одна или «много»)
const GENERATIONS: Record<"one" | "few" | "many", string> = {
  one: "{n} генерация модели за период",
  few: "{n} генерации моделей за период",
  many: "{n} генераций моделей за период",
};
function generationsLabel(n: number): string {
  const lang = getLang();
  const form = new Intl.PluralRules(lang === "ru" ? "ru-RU" : lang).select(n);
  const key = lang === "ru" ? (form === "one" ? "one" : form === "few" ? "few" : "many") : (form === "one" ? "one" : "many");
  return t(GENERATIONS[key], { n: fmt(n) });
}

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

function Meter({ icon: Icon, label, used, limit, percent, testId, state = "ok", format = fmt }: {
  icon: LucideIcon; label: string; used: number; limit?: number | null; percent?: number | null; testId: string;
  state?: LimitState; format?: (n: number) => string;
}) {
  const pct = Math.min(100, Math.max(0, percent ?? 0));
  // Цвет — только при действующих ограничениях (enforce); иначе расход информативный
  const tone = state === "stop" ? "bg-danger" : state === "warn" ? "bg-warning" : "bg-accent-strong";
  return (
    <div data-testid={testId} data-state={state} className="min-w-0 rounded-2xl bg-panel p-4 ring-1 ring-line/70">
      <span className="flex items-center gap-2 text-sm text-muted">
        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.8} />
        <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
      </span>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5">
        <span className="text-2xl font-semibold tracking-tight text-ink">{format(used)}</span>
        {limit ? <span className="text-sm text-muted">{t("из {n}", { n: format(limit) })}</span> : <span className="text-sm text-muted">{t("без лимита")}</span>}
      </p>
      {limit ? (
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-panel-3" role="progressbar" aria-label={label}
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
          <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
        </div>
      ) : null}
      {limit ? <p className="mt-1.5 text-xs text-muted">{t("использовано {p}%", { p: (percent ?? 0).toLocaleString(getLocale(), { maximumFractionDigits: 1 }) })}</p> : null}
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

function PlanCard({ plan, current, action }: { plan: PlanInfo; current: boolean; action?: ReactNode }) {
  const lim = plan.limits;
  const monthly = plan.period ? plan.period === "calendar_month" : !plan.period_days;
  const rows: string[] = [
    monthly ? t("Лимиты на календарный месяц") : t("Лимиты на {n} дней с даты оплаты", { n: plan.period_days ?? 30 }),
    lim.generations ? generationsLabel(lim.generations) : t("Генерации без лимита"),
    lim.llm_tokens ? t("{n} токенов ИИ-инженера за период", { n: compact(lim.llm_tokens) }) : t("Токены без лимита"),
    (plan.download ?? plan.paid) ? t("Скачивание моделей") : t("Только просмотр в Студии, без скачивания"),
  ];
  return (
    <article data-testid={`plan-card-${plan.id}`} aria-current={current ? "true" : undefined}
      className={`flex min-w-0 flex-col rounded-2xl p-5 ring-1 ${current ? "bg-accent-soft/40 ring-accent/60" : "bg-panel ring-line/70"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold tracking-tight text-ink">{plan.title}</h3>
        {current && <span className="rounded-full bg-accent-strong px-2.5 py-0.5 text-xs font-medium text-white">{t("Текущий")}</span>}
      </div>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5">
        <span className="text-3xl font-semibold tracking-tight text-ink">{plan.price_rub ? rub(plan.price_rub) : t("Бесплатно")}</span>
        {plan.price_rub && plan.period_days ? <span className="text-sm text-muted">{t("за {n} дней с даты оплаты", { n: plan.period_days })}</span> : null}
      </p>
      <ul className="mt-4 flex-1 space-y-2">
        {rows.map((r) => (
          <li key={r} className="flex items-start gap-2 text-sm text-ink-2">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" strokeWidth={2} />
            <span className="min-w-0 [overflow-wrap:anywhere]">{r}</span>
          </li>
        ))}
      </ul>
      {action && <div className="mt-5">{action}</div>}
    </article>
  );
}

const btn = "inline-flex w-full items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-medium transition-colors";

function PayAction({ plan, serverEnabled, provider, onPaid }: { plan: PlanInfo; serverEnabled: boolean; provider: string | null; onPaid: () => void }) {
  const { token } = useAuth();
  const [create, created] = useCreatePaymentMutation();
  const [complete, completed] = useCompleteMockPaymentMutation();
  const [payment, setPayment] = useState<Payment | null>(null);
  const [failed, setFailed] = useState(false);

  if (!BILLING_FLAG || !serverEnabled) {
    return (
      <div data-testid="plan-pay-soon">
        <button type="button" disabled className={`${btn} cursor-not-allowed bg-panel-3 text-muted`}>
          <Clock className="h-4 w-4" strokeWidth={1.8} />{t("Оплата скоро")}
        </button>
        <p className="mt-2 text-center text-xs text-muted">{t("Приём оплаты подключим позже.")}</p>
      </div>
    );
  }
  if (!token) {
    return (
      <button type="button" data-testid="plan-pay-login" onClick={() => authStore.openDialog("login")} className={`${btn} bg-accent-strong text-white hover:bg-accent-strong-hover`}>
        <LogIn className="h-4 w-4" strokeWidth={1.8} />{t("Войдите, чтобы оплатить")}
      </button>
    );
  }
  if (payment?.status === "succeeded") {
    return <p data-testid="plan-pay-done" className="rounded-xl bg-success-soft p-3 text-center text-sm text-ink">{t("Оплата прошла. Спасибо!")}</p>;
  }
  const pay = async () => {
    setFailed(false);
    try { setPayment(await create({ plan: plan.id }).unwrap()); } catch { setFailed(true); }
  };
  const finish = async () => {
    if (!payment) return;
    setFailed(false);
    try {
      const r = await complete({ id: payment.id, status: "succeeded" }).unwrap();
      setPayment({ ...payment, status: r.status });
      onPaid();
    } catch { setFailed(true); }
  };
  return (
    <div data-testid="plan-pay">
      {!payment ? (
        <button type="button" onClick={pay} disabled={created.isLoading} className={`${btn} bg-accent-strong text-white enabled:hover:bg-accent-strong-hover disabled:opacity-60`}>
          <CreditCard className="h-4 w-4" strokeWidth={1.8} />{t("Оплатить {sum}", { sum: rub(plan.price_rub) })}
        </button>
      ) : provider === "mock" ? (
        <>
          <p className="mb-2 rounded-xl bg-warning-soft p-3 text-xs text-ink">{t("Тестовый режим: деньги не списываются.")}</p>
          <button type="button" onClick={finish} disabled={completed.isLoading} className={`${btn} bg-accent-strong text-white enabled:hover:bg-accent-strong-hover disabled:opacity-60`}>
            {t("Завершить тестовую оплату")}
          </button>
        </>
      ) : (
        <p className="text-center text-sm text-muted">{t("Платёж создан, ожидаем подтверждения.")}</p>
      )}
      {failed && <p role="alert" className="mt-2 text-center text-xs text-danger">{t("Не удалось провести оплату. Попробуйте позже.")}</p>}
    </div>
  );
}

const LIMIT_NAMES: Record<"generations" | "llm_tokens", string> = { generations: "генераций моделей", llm_tokens: "токенов ИИ-инженера" };

/** Плашки 80 % и 100 % — только когда лимиты действуют (enforce, T132) */
function LimitNotice({ u }: { u: AccountUsage }) {
  if (!u.enforce) {
    return <p data-testid="plan-not-enforced" className="mt-2 flex items-center gap-1.5 text-xs text-muted"><Info className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />{t("Ограничения пока не действуют")}</p>;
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
  const usage = useGetAccountUsageQuery(30);
  const plans = useGetAccountPlansQuery();
  const u = usage.data;
  const p = plans.data;
  const loading = usage.isLoading || plans.isLoading;
  const error = usage.isError || plans.isError;
  const paidPlan = p?.plans.find((x) => x.id === p.paid_plan) ?? p?.plans.find((x) => x.paid);
  const freePlan = p?.plans.find((x) => !x.paid);
  const currentId = u ? (u.paid ? paidPlan?.id : freePlan?.id) : undefined;

  return (
    <Layout title={t("Тарифный план")}>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-4xl pt-4">
          <p className="text-[15px] text-muted">{t("Текущий тариф, лимиты и расход генераций и токенов ИИ-инженера.")}</p>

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
                  used={u.usage.generations} limit={u.limits.generations} percent={u.percent.generations} />
                <Meter testId="plan-meter-tokens" icon={Cpu} label={t("Токены ИИ-инженера")} format={compact}
                  state={u.enforce ? limitState(u, "llm_tokens") : "ok"}
                  used={u.usage.llm_tokens} limit={u.limits.llm_tokens} percent={u.percent.llm_tokens} />
              </div>
              <LimitNotice u={u} />
              <p className="mt-2 text-xs text-muted">
                {t("Запрос {i} · ответ {o} · вызовов модели {c}", { i: compact(u.usage.llm_tokens_in), o: compact(u.usage.llm_tokens_out), c: fmt(u.usage.llm_calls) })}
              </p>
              <DailyTokens days={u.days} />
            </section>
          )}

          {p && freePlan && paidPlan && (
            <section data-testid="plan-compare" aria-label={t("Сравнение тарифов")} className="mt-8">
              <h2 className="text-lg font-semibold tracking-tight text-ink">{t("Сравнение тарифов")}</h2>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <PlanCard plan={freePlan} current={currentId === freePlan.id} />
                <PlanCard plan={paidPlan} current={currentId === paidPlan.id}
                  action={currentId === paidPlan.id ? undefined : (
                    <PayAction plan={paidPlan} serverEnabled={p.billing_enabled} provider={p.provider}
                      onPaid={() => { usage.refetch(); plans.refetch(); }} />
                  )} />
              </div>
              <p className="mt-3 text-xs text-muted">{t("Цены в рублях. Лимиты обнуляются в начале каждого периода.")}</p>
            </section>
          )}
        </div>
      </main>
    </Layout>
  );
}
