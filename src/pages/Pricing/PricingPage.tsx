import { useMemo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Building2, CreditCard, Factory, Info, Mail, UserPlus, type LucideIcon } from "lucide-react";
import Layout from "../../components/Layout";
import { authStore, useAuth } from "../../auth/authStore";
import { t } from "../../i18n/i18n";
import { mergePricing, resolveCurrentPlanId, vatPct, type PricingPlan } from "../../pricing/catalog";
import { useGetAccountPlansQuery } from "../../api/repository/BillingApi";
import PayButton from "../../billing/PayButton";
import { pricingFaq } from "../../pricing/faq";
import PricingSection, { PaySoon } from "../Plan/PricingSection";
import JsonLd from "../../seo/JsonLd";
import seo from "../../seo/pages.json";
import { COMPANY } from "../../company/company";
import { seatLdText } from "../../pricing/bureau";

// /pricing — публичная страница тарифов. Цены и лимиты — только из каталога (src/pricing/catalog.ts),
// как на /account/plan; здесь их не повторяем. Ставку вознаграждения Фабрики не называем.

// T179: оплата на /pricing — только при VITE_BILLING_ENABLED=1, вошедшему пользователю и billing_enabled от сервера.
// Иначе (и при пререндере) страница как раньше: каталог без сервера и кнопка «Начать бесплатно» / «Мой тариф».
const BILLING_FLAG = import.meta.env.VITE_BILLING_ENABLED === "1";
const PAGE_URL = `${seo.origin}/pricing`;
const primary = "inline-flex items-center justify-center gap-1.5 rounded-full bg-accent-strong px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-strong-hover active:bg-accent-strong-active";
const secondary = "inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-medium text-ink ring-1 ring-line-strong transition-colors hover:bg-panel-3";

/** Гость — регистрация; вошедший — свой тариф в личном кабинете */
function StartButton({ signedIn, wide = false, testId }: { signedIn: boolean; wide?: boolean; testId?: string }) {
  const cls = `${primary} ${wide ? "w-full" : ""}`;
  if (signedIn) {
    return (
      <Link to="/account/plan" data-testid={testId} className={cls}>
        <CreditCard className="h-4 w-4" strokeWidth={1.8} />{t("Мой тариф")}
      </Link>
    );
  }
  return (
    <button type="button" data-testid={testId} onClick={() => authStore.openDialog("register")} className={cls}>
      <UserPlus className="h-4 w-4" strokeWidth={1.8} />{t("Начать бесплатно")}
    </button>
  );
}

function productLd(plans: PricingPlan[]) {
  const pack = plans.find((p) => p.pack && !p.variant_of)?.pack;
  const seat = plans.find((p) => p.seat_addon)?.seat_addon;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: t("ZAPUSK — инженерная ИИ платформа"),
    description: t("ИИ-инженер ведёт от запроса в чате до CAD-модели, расчёта и производства."),
    brand: { "@type": "Brand", name: COMPANY.name },
    url: PAGE_URL,
    image: seo.defaultImage,
    offers: [
      ...plans.map((p) => offer(t(p.title), p.price_rub, p.business_only ? t("Только для организаций и ИП") : undefined)),
      // Пакет генераций и доп. место «Бюро» — отдельные позиции оферты (п. 7.2 и 9.4)
      ...(pack ? [offer(t("Пакет {n} генераций", { n: String(pack.generations) }), pack.price_rub, packLdText(plans, pack.validity_months))] : []),
      ...(seat ? [offer(t("Доп. место «Бюро»"), seat.price_rub, seatLdText(seat))] : []),
    ],
  };
}

/** Описание пакета в JSON-LD: срок и тарифы, к которым его можно докупить */
function packLdText(plans: PricingPlan[], months: number | null) {
  const owners = plans.filter((p) => p.pack && !p.variant_of).map((p) => t(p.title)).join(", ");
  const forPlans = t("Для тарифов {plans}", { plans: owners });
  return months ? `${t("Действует {n} месяцев с даты оплаты", { n: String(months) })}. ${forPlans}` : forPlans;
}

/** Позиция Offer: цена с НДС (valueAddedTaxIncluded). availability не ставим — оплата ещё не подключена */
function offer(name: string, price: number, description?: string) {
  return {
    "@type": "Offer",
    name,
    ...(description ? { description } : {}),
    price: String(price),
    priceCurrency: "RUB",
    priceSpecification: { "@type": "PriceSpecification", price: String(price), priceCurrency: "RUB", valueAddedTaxIncluded: true },
    url: PAGE_URL,
  };
}

function faqLd(items: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })),
  };
}

function InfoCard({ icon: Icon, title, text, children, testId }: {
  icon: LucideIcon; title: string; text: string; children: ReactNode; testId: string;
}) {
  return (
    <section data-testid={testId} className="flex min-w-0 flex-col rounded-2xl bg-panel p-5 ring-1 ring-line/70 sm:p-6">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-card text-accent ring-1 ring-line/70">
        <Icon className="h-5 w-5" strokeWidth={1.7} />
      </span>
      <h2 className="mt-4 text-lg font-semibold tracking-tight text-ink">{title}</h2>
      <p className="mt-1.5 flex-1 text-[15px] text-ink-2">{text}</p>
      <div className="mt-4 flex flex-wrap gap-2">{children}</div>
    </section>
  );
}

export default function PricingPage() {
  const { token } = useAuth();
  const signedIn = Boolean(token);
  const server = useGetAccountPlansQuery(undefined, { skip: !BILLING_FLAG || !signedIn }).data;
  const live = BILLING_FLAG && signedIn && server?.billing_enabled ? server : undefined;
  const plans = useMemo(() => mergePricing(live), [live]);
  const currentId = live ? resolveCurrentPlanId(live.current, live.plans.find((x) => x.id === live.current)?.paid, live) : undefined;
  const faq = pricingFaq(plans);

  return (
    <Layout>
      <JsonLd id="pricing-product" data={productLd(plans)} />
      <JsonLd id="pricing-faq" data={faqLd(faq)} />
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-12 sm:px-6">
        <div data-testid="pricing-page" className="mx-auto max-w-6xl pt-6 sm:pt-10">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-soft text-accent-text">
            <CreditCard className="h-[22px] w-[22px]" strokeWidth={1.7} />
          </span>
          <h1 className="mt-4 max-w-4xl text-balance text-[28px] font-medium leading-tight tracking-tight text-ink sm:text-[36px]">
            {t("Тарифы ИИ-инженера для чертежей и CAD-моделей")}
          </h1>
          <p className="mt-2 max-w-2xl text-[15px] text-muted sm:text-base">
            {t("Сколько стоит генерация CAD-модели: бесплатный тариф FREE для старта, Старт и PRO для инженера, «Бюро» для команды. ИИ-инженер ведёт от запроса в чате до модели, расчёта и производства.")}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <StartButton signedIn={signedIn} testId="pricing-start" />
            <Link to="/help/plan#stranitsa-tarify" data-testid="pricing-help" className={secondary}>{t("Как работают тарифы")}</Link>
          </div>

          <p role="note" data-testid="pricing-notice" className="mt-6 flex items-start gap-2.5 rounded-2xl bg-accent-soft px-4 py-3 text-[15px] text-ink">
            <Info className="mt-0.5 h-[18px] w-[18px] shrink-0 text-accent" strokeWidth={1.8} />
            <span>{t("Оплата подключается. До её запуска ограничения тарифов не действуют.")}</span>
          </p>

          {live ? (
            <PricingSection plans={plans} currentId={currentId} vat={vatPct(live)} title="Тарифы и цены"
              action={(plan) => plan.api ? <PayButton key={plan.id} plan={plan.id} /> : <PaySoon />} />
          ) : (
            <PricingSection plans={plans} vat={vatPct(undefined)} title="Тарифы и цены" cta={() => <StartButton signedIn={signedIn} wide />} />
          )}

          <div className="mt-10 grid gap-3 md:grid-cols-2">
            <InfoCard icon={Building2} testId="pricing-enterprise" title={t("Для предприятий")}
              text={t("Корпоративный доступ для команды инженеров и ядро знаний в инфраструктуре предприятия. Условия — по запросу.")}>
              <a href={`mailto:${COMPANY.email}`} className={primary}>
                <Mail className="h-4 w-4" strokeWidth={1.8} />{COMPANY.email}
              </a>
            </InfoCard>
            <InfoCard icon={Factory} testId="pricing-vendors" title={t("Производителям")}
              text={t("Подключите производство к Фабрике ZAPUSK: заявка организации, паспорт возможностей и кабинет фабриканта. Вознаграждение платформы — процент от оплаченного заказа.")}>
              <Link to="/factory/join" className={secondary}>
                {t("Подключиться к Фабрике")}<ArrowRight className="h-4 w-4" strokeWidth={1.8} />
              </Link>
            </InfoCard>
          </div>

          <section data-testid="pricing-faq" aria-labelledby="pricing-faq-title" className="mt-10">
            <h2 id="pricing-faq-title" className="text-[20px] font-medium tracking-tight text-ink">{t("Частые вопросы")}</h2>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {faq.map((item) => (
                <article key={item.id} id={`faq-${item.id}`} className="min-w-0 rounded-2xl bg-panel p-5 ring-1 ring-line/70">
                  <h3 className="text-[15px] font-medium text-ink">{item.q}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{item.a}</p>
                </article>
              ))}
            </div>
          </section>
        </div>
      </main>
    </Layout>
  );
}
