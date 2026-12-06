import { useState, type ReactNode } from "react";
import { Check, Clock } from "lucide-react";
import { t } from "../../i18n/i18n";
import { compact, fmt, plural, rub, type Forms } from "../../pricing/format";
import type { PricingPlan } from "../../pricing/catalog";
import { seatTokens } from "../../pricing/bureau";

// Тарифы FREE / Старт / PRO (30 дней или год) / Бюро. Цены и лимиты — из mergePricing (сервер, иначе src/pricing/catalog.ts).

const WELCOME: Forms = ["{n} приветственная генерация при регистрации", "{n} приветственные генерации при регистрации", "{n} приветственных генераций при регистрации"];
const PER_MONTH: Forms = ["Затем {n} генерация в месяц", "Затем {n} генерации в месяц", "Затем {n} генераций в месяц"];
const PER_PERIOD: Forms = ["{n} генерация за 30 дней", "{n} генерации за 30 дней", "{n} генераций за 30 дней"];
const TEAM_QUOTA: Forms = ["{n} генерация за 30 дней — общая квота команды", "{n} генерации за 30 дней — общая квота команды", "{n} генераций за 30 дней — общая квота команды"];
const PER_SEAT: Forms = ["{n} генерация на место за 30 дней", "{n} генерации на место за 30 дней", "{n} генераций на место за 30 дней"];
const SEATS: Forms = ["{n} место в команде", "{n} места в команде", "{n} мест в команде"];
const PACK: Forms = ["Пакет {n} генерация — {price}", "Пакет {n} генерации — {price}", "Пакет {n} генераций — {price}"];
const VALID_MONTHS: Forms = ["действует {n} месяц с даты оплаты", "действует {n} месяца с даты оплаты", "действует {n} месяцев с даты оплаты"];
const SEAT_ADDON_TOKENS: Forms = ["Доп. место — {price} за {days} дней, +{n} генерация и +{tokens} токенов ИИ-инженера к квоте команды", "Доп. место — {price} за {days} дней, +{n} генерации и +{tokens} токенов ИИ-инженера к квоте команды", "Доп. место — {price} за {days} дней, +{n} генераций и +{tokens} токенов ИИ-инженера к квоте команды"];
const SEAT_ADDON: Forms = ["Доп. место — {price} за {days} дней, +{n} генерация к квоте", "Доп. место — {price} за {days} дней, +{n} генерации к квоте", "Доп. место — {price} за {days} дней, +{n} генераций к квоте"];
const YEAR_MONTHS: Forms = ["Год по цене {n} месяца", "Год по цене {n} месяцев", "Год по цене {n} месяцев"];

function rows(plan: PricingPlan): string[] {
  const out: string[] = [];
  if (plan.seats) out.push(plural(plan.seats, SEATS));
  if (!plan.period_days) {
    if (plan.welcome_generations) out.push(plural(plan.welcome_generations, WELCOME));
    if (plan.generations) out.push(plural(plan.generations, PER_MONTH));
    if (plan.llm_tokens) out.push(t("{n} токенов ИИ-инженера в месяц", { n: compact(plan.llm_tokens) }));
  } else {
    if (plan.year_months_price) out.push(plural(plan.year_months_price, YEAR_MONTHS));
    // «Бюро»: общая квота команды (п. 9.4 оферты); без team_quota — лимиты на место
    const perSeat = Boolean(plan.seats && !plan.team_quota);
    if (plan.generations) out.push(plural(plan.generations, plan.team_quota ? TEAM_QUOTA : perSeat ? PER_SEAT : PER_PERIOD));
    if (plan.llm_tokens) {
      const key = plan.team_quota ? "{n} токенов ИИ-инженера за 30 дней — общая квота команды" : perSeat ? "{n} токенов ИИ-инженера на место за 30 дней" : "{n} токенов ИИ-инженера за 30 дней";
      out.push(t(key, { n: compact(plan.llm_tokens) }));
    }
    const seat = plan.seat_addon;
    if (seat) {
      const vars = { price: rub(seat.price_rub), days: String(seat.period_days) };
      const tokens = seatTokens(seat);
      out.push(tokens ? plural(seat.generations, SEAT_ADDON_TOKENS, { ...vars, tokens: compact(tokens) }) : plural(seat.generations, SEAT_ADDON, vars));
      out.push(t("Доп. место в середине периода — пропорционально оставшимся дням, включая день подключения: {price} × дни / {days}, дальше по полной цене", vars));
    }
  }
  if (plan.download_included) out.push(t("Скачивание STL/STEP включено"));
  else if (plan.download_price_rub) out.push(t("Скачивание STL/STEP — {price} за версию, повторно бесплатно", { price: rub(plan.download_price_rub) }));
  else out.push(t("Только просмотр в Студии, без скачивания"));
  if (plan.team_files) out.push(plan.team_files_ready ? t("Общие «Мои файлы» команды") : t("Общие «Мои файлы» команды — скоро"));
  if (plan.priority_queue) out.push(t("Приоритетная очередь генерации"));
  if (plan.pack) {
    const pack = plural(plan.pack.generations, PACK, { price: rub(plan.pack.price_rub) });
    out.push(plan.pack.validity_months ? t("{pack}, {validity}", { pack, validity: plural(plan.pack.validity_months, VALID_MONTHS) }) : pack);
  }
  if (plan.auto_renew === false) out.push(t("Без автопродления"));
  return out;
}

function periodText(plan: PricingPlan): string | null {
  if (!plan.price_rub || !plan.period_days) return null;
  return plan.period_days >= 360 ? t("за год") : t("за {n} дней", { n: plan.period_days });
}

const btn = "inline-flex w-full items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-medium transition-colors";

export function PaySoon() {
  return (
    <div data-testid="plan-pay-soon">
      <button type="button" disabled className={`${btn} cursor-not-allowed bg-panel-3 text-muted`}>
        <Clock className="h-4 w-4" strokeWidth={1.8} />{t("Оплата скоро")}
      </button>
    </div>
  );
}

function Card({ plan, current, action, toggle, addon }: { plan: PricingPlan; current: boolean; action?: ReactNode; toggle?: ReactNode; addon?: ReactNode }) {
  const period = periodText(plan);
  return (
    <article data-testid={`plan-card-${plan.variant_of ?? plan.id}`} data-plan={plan.id} data-source={plan.from_api ? "api" : "config"}
      aria-current={current ? "true" : undefined}
      className={`flex min-w-0 flex-col rounded-2xl p-5 ring-1 ${current ? "bg-accent-soft/40 ring-accent/60" : "bg-panel ring-line/70"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold tracking-tight text-ink">{t(plan.variant_of ? "PRO" : plan.title)}</h3>
        {current && <span className="rounded-full bg-accent-strong px-2.5 py-0.5 text-xs font-medium text-white">{t("Текущий")}</span>}
      </div>
      {plan.business_only && <p data-testid="plan-business-only" className="mt-1 text-xs font-medium text-muted">{t("Только для организаций и ИП")}</p>}
      {toggle}
      <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5">
        <span data-testid="plan-price" className="text-3xl font-semibold tracking-tight text-ink">{plan.price_rub ? rub(plan.price_rub) : t("Бесплатно")}</span>
        {period && <span className="text-sm text-muted">{period}</span>}
      </p>
      <ul className="mt-4 flex-1 space-y-2">
        {rows(plan).map((r) => (
          <li key={r} className="flex items-start gap-2 text-sm text-ink-2">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" strokeWidth={2} />
            <span className="min-w-0 [overflow-wrap:anywhere]">{r}</span>
          </li>
        ))}
      </ul>
      {addon && <div data-testid="plan-addon-action" className="mt-3">{addon}</div>}
      {action && <div className="mt-5">{action}</div>}
    </article>
  );
}

/** PRO: переключатель «30 дней / Год» внутри карточки */
function ProToggle({ year, onChange }: { year: boolean; onChange: (year: boolean) => void }) {
  const item = (on: boolean) => `min-w-0 rounded-full px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent ${on ? "bg-accent-strong text-white" : "text-ink hover:bg-panel-2"}`;
  return (
    <div role="radiogroup" aria-label={t("Срок PRO")} className="mt-3 grid w-fit grid-cols-2 gap-1 rounded-full bg-card p-1 ring-1 ring-line-strong">
      <button type="button" role="radio" aria-checked={!year} onClick={() => onChange(false)} className={item(!year)}>{t("30 дней")}</button>
      <button type="button" role="radio" aria-checked={year} onClick={() => onChange(true)} className={item(year)}>{t("Год")}</button>
    </div>
  );
}

export default function PricingSection({ plans, currentId, action, addonAction, cta, vat, title = "Сравнение тарифов" }: {
  plans: PricingPlan[];
  currentId?: string;
  /** Кнопка оплаты для тарифа, который сервер умеет оплачивать (payable); остальным — «Оплата скоро» */
  action?: (plan: PricingPlan) => ReactNode;
  /** Кнопка покупки пакета генераций (plan.pack) в карточке тарифа, под списком. По умолчанию кнопки нет */
  addonAction?: (plan: PricingPlan) => ReactNode;
  /** Публичная страница /pricing: одна кнопка у каждой карточки вместо оплаты (регистрация или переход к тарифу) */
  cta?: (plan: PricingPlan) => ReactNode;
  /** НДС в ценах, % — строка «Цены указаны с НДС …» под карточками */
  vat?: number;
  /** Заголовок секции (переводится через t()) */
  title?: string;
}) {
  const [year, setYear] = useState(false);
  const by = (id: string) => plans.find((p) => p.id === id);
  const pro = year ? by("pro_year") ?? by("pro") : by("pro");
  const list = [by("free"), by("start"), pro, by("bureau")].filter((p): p is PricingPlan => Boolean(p));
  const yearDays = plans.find((p) => p.id === "pro_year")?.period_days ?? 360;
  // У подписчика PRO год users.plan = "pro": на карточке года оплату не предлагаем
  const cardAction = (plan: PricingPlan, current: boolean) => {
    if (cta) return cta(plan);
    if (current || !plan.price_rub || (plan.variant_of && plan.variant_of === currentId)) return undefined;
    return plan.payable && action ? action(plan) : <PaySoon />;
  };

  return (
    <section data-testid="plan-compare" aria-label={t(title)} className="mt-8">
      <h2 className="text-lg font-semibold tracking-tight text-ink">{t(title)}</h2>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {list.map((plan) => {
          const current = currentId === plan.id;
          return (
            <Card key={plan.variant_of ?? plan.id} plan={plan} current={current} action={cardAction(plan, current)}
              addon={plan.pack && addonAction ? addonAction(plan) : undefined}
              toggle={plan.id === "pro" || plan.variant_of === "pro" ? <ProToggle year={plan.id === "pro_year"} onChange={setYear} /> : undefined} />
          );
        })}
      </div>
      {vat !== undefined && <p data-testid="plan-vat" className="mt-3 text-sm font-medium text-ink-2">{t("Цены указаны с НДС {pct} %.", { pct: vat })}</p>}
      <p className={`${vat !== undefined ? "mt-1" : "mt-3"} text-xs text-muted`}>{t("Цены в рублях. Платные тарифы действуют 30 дней с даты оплаты, годовой — {days} дней; лимиты обновляются каждые 30 дней.", { days: fmt(yearDays) })}</p>
    </section>
  );
}
