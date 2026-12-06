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
};

export type PlanAddon = {
  id: string;
  title?: string;
  generations: number;
  price_rub: number;
  currency?: "RUB";
  expires?: boolean;
  /** T179: срок действия пакета, месяцев с даты оплаты; null — без срока */
  validity_months?: number | null;
  /** bureau_seat: срок места и предел количества */
  period_days?: number;
  /** bureau_seat: токены ИИ-инженера, которые место добавляет к квоте команды */
  llm_tokens?: number | null;
  max_quantity?: number;
  for_plans?: string[];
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
  vat_pct?: number;
  current: string;
  paid_plan: string;
  billing_enabled: boolean;
  provider: string | null;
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
};

export type PaymentStatus = "pending" | "succeeded" | "canceled" | "failed";

export type Payment = {
  id: string;
  plan: string;
  amount_rub: number;
  currency: "RUB";
  period_days: number;
  provider: string;
  status: PaymentStatus;
  created_at: string | null;
  paid_at: string | null;
  plan_applied: boolean;
  confirmation_url: string | null;
};
