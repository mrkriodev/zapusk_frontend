// T133: тарифы, использование и платежи (backend: GET /account/usage, GET /account/plans, /billing/*)

export type PlanLimits = { generations?: number | null; llm_tokens?: number | null };

export type PlanInfo = {
  id: string;
  title: string;
  price_rub: number;
  currency: "RUB";
  /** calendar_month — календарный месяц (FREE); Nd_from_payment — N дней с даты оплаты (PRO) */
  period?: string;
  /** null у calendar_month */
  period_days: number | null;
  paid: boolean;
  limits: PlanLimits;
  /** Скачивание моделей в Студии (решение 41: на FREE — только просмотр). Запрет проверяет сервер (T132). */
  download?: boolean;
  /** Порог предупреждения, % от лимита (null — без предупреждения) и порог остановки */
  warn_pct?: number | null;
  stop_pct?: number;
  /** Тарифы v2 (backend PR #131): pro_year → user_plan "pro", periods 12, total_days 360 */
  user_plan?: string;
  periods?: number;
  total_days?: number;
  autorenew?: boolean;
  /** «Бюро»: мест в команде; limits_per_seat — лимиты указаны на одно место */
  seats?: number | null;
  limits_per_seat?: boolean;
  /** T179 (backend PR #158): «Бюро» — limits.generations это общая квота команды */
  team_quota?: boolean;
  priority_queue?: boolean;
  shared_files?: boolean;
  /** Общие «Мои файлы» команды уже работают (как в GET /account/team); нет поля или false — «скоро» */
  shared_files_available?: boolean;
  price_range_rub?: [number, number] | null;
  /** FREE: разовое скачивание версии модели, ₽ */
  download_price_rub?: number | null;
  /** T179: оплата тарифа временно закрыта сервером (решает сервер, фронт только показывает «Оплата скоро») */
  pay_hold?: boolean;
  /** T179: у тарифа можно включить автопродление (месячные); у годового и пакетов — нет */
  autorenew_available?: boolean;
};

export type PlanAddon = {
  /** "generation_pack" — пакет генераций; "bureau_seat" — доп. место «Бюро» (T179) */
  id: string;
  title?: string;
  generations: number;
  price_rub: number;
  /** T179: деньги — основное поле в копейках, *_rub рядом для показа */
  price_kopecks?: number;
  currency?: "RUB";
  expires?: boolean;
  /** T179: срок действия пакета, месяцев с даты оплаты; null — без срока */
  validity_months?: number | null;
  /** bureau_seat: срок места и предел количества */
  period_days?: number;
  /** bureau_seat: токены ИИ-инженера, которые место добавляет к квоте команды */
  llm_tokens?: number | null;
  /** bureau_seat: место в середине периода оплачивается пропорционально оставшимся дням */
  prorated?: boolean;
  max_quantity?: number;
  for_plans?: string[];
  /** T179, пакет: цена одной генерации для удержания при возврате */
  price_per_generation_kopecks?: number | null;
};

export type DownloadPurchase = {
  product: "model_download";
  plan: string;
  price_rub: number;
  currency?: "RUB";
  per?: string;
  formats?: string[];
  repeat_free?: boolean;
};

export type AccountPlans = {
  plans: PlanInfo[];
  /** v2: пакет генераций и др. */
  addons?: PlanAddon[];
  /** v2: приветственные генерации при регистрации */
  welcome_generations?: number;
  /** v2: разовая покупка скачивания на FREE */
  download_purchase?: DownloadPurchase | null;
  /** T179: НДС в ценах, % */
  vat_pct?: number | null;
  current: string;
  paid_plan: string;
  billing_enabled: boolean;
  /** "gpb_sbp" — СБП Газпромбанка (T179), "mock" — тестовый провайдер */
  provider: string | null;
  /** T179: действующая редакция оферты; её версию отправляем при оплате */
  offer?: { version: string; url?: string; refund_url?: string } | null;
  /** T179: условия автопродления — отдельное согласие, версия обязательна при autorenew=true */
  autorenew_terms?: { version: string; url?: string } | null;
  /** T179: автопродление в целом доступно (месячные тарифы) */
  autorenew_available?: boolean;
  methods?: string[];
};

export type LimitState = "ok" | "warn" | "stop";

export type UsageDay = { day: string; tokens_in: number; tokens_out: number; calls: number };

export type AccountUsage = {
  plan: string;
  plan_title: string;
  paid: boolean;
  period: { start: string; end: string; basis: "calendar_month" | "paid_period"; kind?: string; days?: number | null };
  limits: PlanLimits;
  download?: boolean;
  usage: { generations: number; llm_tokens: number; llm_tokens_in: number; llm_tokens_out: number; llm_calls: number };
  percent: { generations: number | null; llm_tokens: number | null };
  thresholds?: { warn_pct: number | null; stop_pct: number };
  state?: { generations: LimitState; llm_tokens: LimitState };
  /** Лимиты действуют (флаг T132 plan_limits_enforce); false — расход только информативный */
  enforce?: boolean;
  days: UsageDay[];
  billing_enabled: boolean;
  /** v2: остаток приветственных и пакетных генераций (тратятся после лимита тарифа) */
  bonus?: { welcome_generations: number; extra_generations: number };
  /** T179 (#160), «Бюро»: общий расход команды; limits/usage уже подменены на командные, *_own — свой */
  team?: {
    id: string; generations_used: number; generations_limit: number | null;
    llm_tokens_used?: number; llm_tokens_limit?: number | null; extra_seats?: number; seats?: number;
  } | null;
  /** T179 (#160), п. 7.5 оферты: остаток квоты от сервера; null — без лимита */
  remaining?: { generations: number | null; llm_tokens: number | null } | null;
  /** T179 (#160), п. 7.1: false — токены исчерпаны, ИИ-инженер недоступен до нового периода */
  ai_engineer_available?: boolean;
};

/** T179 (#160), п. 9.5: разбивка суммы доп. места — цена × места × оставшиеся дни / период */
export type SeatPriceBreakdown = {
  price_full_kopecks: number; period_days: number; days_left: number; day_of_period?: number; prorated: boolean;
  quantity: number; unit_kopecks: number; unit_rub?: number; amount_kopecks: number; amount_rub?: number;
  rounding?: string; formula?: string; term_end?: string;
  quota_per_seat?: { generations: number; llm_tokens: number };
};

/** T179 (#160): разбивка следующего автосписания — тариф + доп. места по полной цене */
export type RenewalBreakdown = {
  plan_kopecks: number; seats: number; seat_kopecks: number; seats_kopecks: number; total_kopecks: number;
  plan_rub?: number; seat_rub?: number; seats_rub?: number; total_rub?: number;
};

export type PaymentStatus = "pending" | "succeeded" | "canceled" | "failed" | "expired";

export type Payment = {
  id: string;
  product?: "plan" | "generation_pack" | "model_download" | "addon";
  plan: string | null;
  addon?: string | null;
  quantity?: number | null;
  periods?: number | null;
  amount_rub: number;
  amount_kopecks?: number;
  vat_kopecks?: number | null;
  currency: "RUB";
  period_days?: number | null;
  provider: string;
  method?: string;
  status: PaymentStatus;
  created_at: string | null;
  paid_at: string | null;
  plan_applied: boolean;
  confirmation_url?: string | null;
  /** T179 (#160): доп. место — как посчитана сумма (п. 9.5) */
  price_breakdown?: SeatPriceBreakdown | null;
  /** T179: готовая строка для экрана оплаты; нет — собираем из plan/addon/quantity */
  title?: string | null;
  /** T179: до какого момента ждём оплату по QR; после — «истекло» */
  expires_at?: string | null;
  /** T179: СБП — ссылка НСПК для QR и диплинк в приложение банка */
  sbp?: { qr_payload?: string | null; deeplink?: string | null } | null;
  /** T179: код причины отказа (текст — на фронте) */
  failure_reason?: string | null;
  autorenew?: boolean;
  subscription_id?: string | null;
  refundable?: boolean;
  refunded_kopecks?: number | null;
  receipt?: { status: string; url: string | null } | null;
  /** Интервал опроса статуса, с (сервер ещё отдаёт Retry-After) */
  poll_after_s?: number | null;
};

/** T179: POST /billing/payments */
export type CreatePaymentBody = {
  product: "plan" | "generation_pack" | "addon";
  plan?: string;
  /** "bureau_seat" — доп. место «Бюро» */
  addon?: string;
  quantity?: number;
  accept_offer: true;
  offer_version?: string;
  autorenew: boolean;
  /** Обязателен при autorenew=true (иначе 409 autorenew_consent_required) */
  autorenew_consent_version?: string;
  payer_type?: "individual" | "legal";
  payer_inn?: string;
  return_url?: string;
};

/** T179: GET /account/subscription; без подписки — {active: false} */
export type Subscription = {
  active: boolean;
  id?: string | null;
  /** Тариф, который продлевается (может отличаться от текущего plan) */
  subscription_plan?: string | null;
  /** Сколько раз автосписание не прошло (past_due) */
  failed_attempts?: number | null;
  canceled_via?: "user" | "token" | "bank" | string | null;
  /** Доп. места «Бюро»: подключено и сколько продлится со следующего периода */
  extra_seats?: number | null;
  renew_seats?: number | null;
  /** Сумма следующего списания вместе с местами */
  next_amount_kopecks?: number | null;
  next_amount_rub?: number | null;
  /** Конец льготных дней после неудачного списания (п. 6.6 оферты); иначе null */
  grace_until?: string | null;
  next_amount_breakdown?: RenewalBreakdown | null;
  autorenew_terms?: { version: string; url: string } | null;
  plan?: string | null;
  plan_title?: string | null;
  status?: "pending" | "active" | "past_due" | "canceled" | string | null;
  period_start?: string | null;
  period_end?: string | null;
  next_charge_at?: string | null;
  amount_kopecks?: number | null;
  amount_rub?: number | null;
  autorenew?: boolean;
  canceled_at?: string | null;
  consent?: { version: string; accepted_at: string } | null;
};

export type RefundLine = { label: string; amount_kopecks: number; amount_rub?: number };

/** T179: расчёт возврата (раздел 3 контракта) — считает сервер */
export type RefundBreakdown = {
  paid_kopecks: number;
  already_refunded_kopecks?: number;
  total_days?: number | null;
  used_days?: number | null;
  used_generations?: number | null;
  total_generations?: number | null;
  by_days_kopecks?: number | null;
  by_generations_kopecks?: number | null;
  retained_kopecks: number;
  /** Цена одной генерации для удержания по генерациям (у PRO 1327 — 13,27 ₽; у пакета 2900) */
  price_per_generation_kopecks?: number | null;
  refund_kopecks: number;
  refund_rub?: number;
  /** Применённое правило: удержание по дням, по генерациям, пакет (29 ₽ × u) и др. */
  rule?: "days" | "generations" | "pack" | "legal_current_period" | "after_autorenew_cancel" | string;
  rule_text?: string | null;
  lines?: RefundLine[];
};

export type RefundQuote = {
  quote_id: string;
  payment_id: string;
  refund_kopecks: number;
  refund_rub?: number;
  breakdown?: RefundBreakdown | null;
  used_days?: number | null;
  total_days?: number | null;
  used_generations?: number | null;
  valid_until?: string | null;
};

/** calculated — заявление принято и ждёт решения сотрудника */
/** Статусы возврата на бэкенде (api/billing/refunds.py): requested — оспоренный расчёт на ручной проверке */
export type RefundStatus = "requested" | "calculated" | "approved" | "processing" | "succeeded" | "rejected" | "failed";

export type Refund = {
  id: string;
  payment_id: string;
  status: RefundStatus;
  /** Заявление с несогласием с расчётом — ручной разбор */
  dispute?: boolean;
  amount_kopecks: number;
  amount_rub?: number;
  requested_at: string;
  decided_at?: string | null;
  rejected_reason?: string | null;
  receipt?: { status: string; url: string | null } | null;
};
