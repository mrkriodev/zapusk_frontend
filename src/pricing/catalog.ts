import type { AccountPlans, PlanInfo } from "../types/apiTypes/BillingTypes";

/**
 * Тарифы ZAPUSK (утверждено Игорем 05.12.2026). Единственное место с ценами и лимитами на фронте:
 * пока бэкенд не отдаёт полный каталог (контракт пришлёт infra_backend_dev), страница берёт значения отсюда,
 * а всё, что уже есть в GET /account/plans (цена, срок, лимиты, скачивание для того же id), — с сервера.
 * Ставку комиссии Фабрики здесь не храним и нигде не показываем.
 */
export type PlanId = "free" | "start" | "pro" | "pro_year" | "bureau";

export type CatalogPlan = {
  id: PlanId;
  /** Название; переводится через t() */
  title: string;
  price_rub: number;
  /** null — бесплатный тариф без оплачиваемого периода */
  period_days: number | null;
  /** Генерации за период (у «Бюро» — на одно место) */
  generations: number | null;
  /** Токены ИИ-инженера за период; null — не указываем */
  llm_tokens: number | null;
  /** Скачивание STL/STEP входит в тариф */
  download_included: boolean;
  /** FREE: приветственные генерации при регистрации */
  welcome_generations?: number;
  /** FREE: разовое скачивание версии модели, ₽ (повторно — бесплатно) */
  download_price_rub?: number;
  /** Пакет генераций без срока действия */
  pack?: { generations: number; price_rub: number };
  /** Годовой тариф: «год по цене N месяцев», без автопродления */
  year_months_price?: number;
  auto_renew?: boolean;
  /** «Бюро»: мест в команде; генерации считаются на место */
  seats?: number;
  team_files?: boolean;
  priority_queue?: boolean;
  /** Тариф, который виден как вариант оплаты другого (PRO год — у карточки PRO) */
  variant_of?: PlanId;
};

export const PRICING: CatalogPlan[] = [
  { id: "free", title: "FREE", price_rub: 0, period_days: null, generations: 1, llm_tokens: null, download_included: false,
    welcome_generations: 3, download_price_rub: 99 },
  { id: "start", title: "Старт", price_rub: 690, period_days: 30, generations: 30, llm_tokens: 1_000_000, download_included: true },
  { id: "pro", title: "PRO", price_rub: 1990, period_days: 30, generations: 150, llm_tokens: 5_000_000, download_included: true,
    pack: { generations: 10, price_rub: 290 } },
  { id: "pro_year", title: "PRO год", price_rub: 19_900, period_days: 365, generations: 150, llm_tokens: 5_000_000, download_included: true,
    year_months_price: 10, auto_renew: false, variant_of: "pro" },
  { id: "bureau", title: "Бюро", price_rub: 29_900, period_days: 30, generations: 150, llm_tokens: null, download_included: true,
    seats: 5, team_files: true, priority_queue: true },
];

export type PricingPlan = CatalogPlan & {
  /** Значения цены и лимитов пришли с сервера (GET /account/plans) */
  from_api: boolean;
  /** Оплата этого тарифа поддержана сервером сейчас (paid_plan) */
  payable: boolean;
  /** Исходный PlanInfo с сервера — для оплаты */
  api?: PlanInfo;
};

/** Каталог для страницы: конфиг + то, что уже отдаёт сервер для того же id (сервер главнее). */
export function mergePricing(api: AccountPlans | undefined, catalog: CatalogPlan[] = PRICING): PricingPlan[] {
  const byId = new Map((api?.plans ?? []).map((p) => [p.id, p]));
  return catalog.map((plan) => {
    const server = byId.get(plan.id);
    if (!server) return { ...plan, from_api: false, payable: false };
    return {
      ...plan,
      price_rub: server.price_rub,
      period_days: server.paid ? server.period_days ?? plan.period_days : null,
      generations: server.limits?.generations ?? plan.generations,
      llm_tokens: server.limits?.llm_tokens ?? plan.llm_tokens,
      download_included: server.download ?? plan.download_included,
      from_api: true,
      payable: Boolean(server.paid && api?.paid_plan === server.id),
      api: server,
    };
  });
}

/**
 * Текущая карточка. users.plan на сервере бывает вне каталога (PAID_PLANS = min/pro/max):
 * id из каталога — как есть; иначе платному — paid_plan сервера, остальным — "free".
 */
export function resolveCurrentPlanId(
  plan: string | null | undefined, paid: boolean | undefined, api: AccountPlans | undefined,
  catalog: CatalogPlan[] = PRICING,
): string {
  const id = (plan ?? "").trim().toLowerCase();
  if (id && catalog.some((c) => c.id === id)) return id;
  if (paid && api?.paid_plan) return api.paid_plan;
  return "free";
}
