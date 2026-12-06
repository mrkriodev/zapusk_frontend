import type { AccountPlans, PlanInfo } from "../types/apiTypes/BillingTypes";

/**
 * Тарифы ZAPUSK (утверждено Игорем 05.12.2026, правки оферты T179 от 06.12: пакет на 12 месяцев, общая квота «Бюро»,
 * доп. место, цены с НДС 22 %). Сверено с plans.json backend (mrkriodev/zapusk PR #158). Единственное место с ценами и лимитами на фронте — запасной
 * вариант на случай старого ответа GET /account/plans. Всё, что отдаёт сервер (контракт «тарифы v2», backend PR #131):
 * цены, сроки, лимиты, места, пакет, приветственные генерации, цена скачивания — берётся с сервера.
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
  /** Генерации за период (у «Бюро» — общая квота команды, team_quota) */
  generations: number | null;
  /** Токены ИИ-инженера за период (у «Бюро» — общая квота команды, расход всех мест суммируется); null — не указываем */
  llm_tokens: number | null;
  /** Скачивание STL/STEP входит в тариф */
  download_included: boolean;
  /** FREE: приветственные генерации при регистрации */
  welcome_generations?: number;
  /** FREE: разовое скачивание версии модели, ₽ (повторно — бесплатно) */
  download_price_rub?: number;
  /** Пакет генераций; validity_months — срок действия с даты оплаты (п. 7.2 оферты: 12 месяцев), null — без срока */
  pack?: { generations: number; price_rub: number; validity_months: number | null };
  /** Годовой тариф: «год по цене N месяцев», без автопродления */
  year_months_price?: number;
  auto_renew?: boolean;
  /** «Бюро»: мест в команде */
  seats?: number;
  /** «Бюро»: генерации — общая квота команды на все места (п. 9.4 оферты) */
  team_quota?: boolean;
  /**
   * «Бюро»: доп. место — +1 место, +generations и +llm_tokens к общей квоте команды на period_days.
   * Купленное в середине периода — price_rub × оставшиеся дни (включая день подключения, п. 9.5 оферты) / period_days, дальше по полной цене.
   */
  seat_addon?: { price_rub: number; period_days: number; generations: number; llm_tokens?: number | null };
  /** Тариф только для организаций и ИП (Бизнес-пользователей, п. 1.8 оферты) */
  business_only?: boolean;
  team_files?: boolean;
  /** Общие файлы команды уже доступны; иначе в карточке пометка «скоро» */
  team_files_ready?: boolean;
  priority_queue?: boolean;
  /** Оплату на фронте пока не открываем, даже если сервер её принимает («Бюро»: блокер по местам в backend #131) */
  pay_hold?: boolean;
  /** Тариф, который виден как вариант оплаты другого (PRO год — у карточки PRO) */
  variant_of?: PlanId;
};

export const PRICING: CatalogPlan[] = [
  { id: "free", title: "FREE", price_rub: 0, period_days: null, generations: 1, llm_tokens: null, download_included: false,
    welcome_generations: 3, download_price_rub: 99 },
  // Пакет генераций докупается на «Старт», PRO и «Бюро» (plans.json бэкенда: addons.generation_pack.for_plans)
  { id: "start", title: "Старт", price_rub: 690, period_days: 30, generations: 30, llm_tokens: 1_000_000, download_included: true,
    pack: { generations: 10, price_rub: 290, validity_months: 12 } },
  { id: "pro", title: "PRO", price_rub: 1990, period_days: 30, generations: 150, llm_tokens: 5_000_000, download_included: true,
    pack: { generations: 10, price_rub: 290, validity_months: 12 } },
  { id: "pro_year", title: "PRO год", price_rub: 19_900, period_days: 360, generations: 150, llm_tokens: 5_000_000, download_included: true,
    year_months_price: 10, auto_renew: false, variant_of: "pro" },
  // «Бюро» (решение Игоря 06.12): 25 млн токенов ИИ-инженера на команду; доп. место +150 генераций и +5 млн токенов
  { id: "bureau", title: "Бюро", price_rub: 29_900, period_days: 30, generations: 750, llm_tokens: 25_000_000, download_included: true,
    seats: 5, team_quota: true, seat_addon: { price_rub: 5382, period_days: 30, generations: 150, llm_tokens: 5_000_000 }, business_only: true,
    pack: { generations: 10, price_rub: 290, validity_months: 12 }, team_files: true, priority_queue: true, pay_hold: true },
];

/** НДС в ценах, % (п. 3.1 и Приложение № 1 оферты); сервер отдаёт vat_pct в GET /account/plans (backend PR #158) */
export const VAT_PCT = 22;

export type PricingPlan = CatalogPlan & {
  /** Значения цены и лимитов пришли с сервера (GET /account/plans) */
  from_api: boolean;
  /** Оплата этого тарифа поддержана сервером сейчас (paid_plan) */
  payable: boolean;
  /** Исходный PlanInfo с сервера — для оплаты */
  api?: PlanInfo;
};

/** Ответ в формате «тарифы v2»: оплачивается любой платный тариф из каталога сервера, а не только paid_plan */
const isV2 = (api: AccountPlans | undefined) => Boolean(api && (api.addons !== undefined || api.welcome_generations !== undefined));

/** Каталог для страницы: конфиг + то, что отдаёт сервер для того же id (сервер главнее). */
export function mergePricing(api: AccountPlans | undefined, catalog: CatalogPlan[] = PRICING): PricingPlan[] {
  const byId = new Map((api?.plans ?? []).map((p) => [p.id, p]));
  const v2 = isV2(api);
  const pack = api?.addons?.find((a) => a.id === "generation_pack");
  const seat = api?.addons?.find((a) => a.id === "bureau_seat");
  // Срок пакета: старый ответ сервера (до T179) поля validity_months не знает — тогда срок из каталога (оферта)
  const catalogPack = catalog.find((p) => p.pack)?.pack;
  return catalog.map((plan) => {
    const server = byId.get(plan.id);
    let out: PricingPlan = { ...plan, from_api: false, payable: false };
    if (server) {
      const base = server.user_plan ? byId.get(server.user_plan) : undefined;
      out = {
        ...out,
        price_rub: server.price_rub,
        period_days: server.paid ? server.total_days ?? server.period_days ?? plan.period_days : null,
        // Старый ответ (до T179) считает генерации «Бюро» на место; квоту команды тогда берём из каталога (оферта, п. 9.4)
        generations: plan.team_quota && server.team_quota === undefined ? plan.generations : server.limits?.generations ?? plan.generations,
        // Токены «Бюро» в старом ответе — на место (5 млн); общую квоту команды тогда тоже берём из каталога
        llm_tokens: plan.team_quota && server.team_quota === undefined ? plan.llm_tokens : server.limits?.llm_tokens ?? plan.llm_tokens,
        download_included: server.download ?? plan.download_included,
        from_api: true,
        // T179: закрыта ли оплата — решает сервер (pay_hold); нет поля — запасной вариант из конфига
        payable: Boolean(server.paid && !(server.pay_hold ?? plan.pay_hold) && (v2 || api?.paid_plan === server.id)),
        api: server,
      };
      if (server.seats !== undefined) out.seats = server.seats ?? undefined;
      if (server.team_quota !== undefined) out.team_quota = server.team_quota;
      if (server.priority_queue !== undefined) out.priority_queue = server.priority_queue;
      if (server.shared_files !== undefined) out.team_files = server.shared_files;
      out.team_files_ready = server.shared_files_available === true;
      if (server.autorenew !== undefined && plan.auto_renew !== undefined) out.auto_renew = server.autorenew;
      if (server.download_price_rub != null) out.download_price_rub = server.download_price_rub;
      // «Год по цене N месяцев» — из цен сервера
      if (plan.year_months_price && base?.price_rub) out.year_months_price = Math.round(server.price_rub / base.price_rub);
    }
    if (v2 && plan.id === "free") {
      if (api?.welcome_generations !== undefined) out.welcome_generations = api.welcome_generations || undefined;
      if (api?.download_purchase !== undefined) out.download_price_rub = api.download_purchase?.price_rub ?? undefined;
    }
    // Пакет генераций: у v2 — для тарифов из for_plans (кроме годового, у карточки PRO он и так виден)
    if (v2) {
      const fits = pack && !plan.variant_of && (pack.for_plans ?? []).includes(plan.id);
      const validity = pack && pack.validity_months !== undefined ? pack.validity_months : catalogPack?.validity_months ?? null;
      out.pack = fits ? { generations: pack.generations, price_rub: pack.price_rub, validity_months: validity } : undefined;
    }
    // Доп. место «Бюро»: с сервера (T179), иначе из каталога
    if (seat && (seat.for_plans ?? []).includes(plan.id)) {
      out.seat_addon = {
        price_rub: seat.price_rub, period_days: seat.period_days ?? 30, generations: seat.generations,
        llm_tokens: seat.llm_tokens !== undefined ? seat.llm_tokens : plan.seat_addon?.llm_tokens,
      };
    }
    return out;
  });
}

/** НДС в ценах, %: с сервера (T179), иначе из каталога */
export const vatPct = (api: AccountPlans | undefined) => api?.vat_pct ?? VAT_PCT;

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
