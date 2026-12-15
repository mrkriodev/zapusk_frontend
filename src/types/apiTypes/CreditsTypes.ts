/**
 * Кредиты: счёт, резерв, журнал (ТЗ 9.2). Контракт zapusk docs/contracts/credits_ledger.md (ветка feature/credits-ledger),
 * разделы 5–5.4 и 7: раздел «Кредиты» в профиле — только при visible в /credits/balance и features.credits_visible
 * (= CREDITS_LEDGER && CREDITS_ESTIMATE_VISIBLE); 402 credits_insufficient — только при features.credits_enforced.
 * Пользователь видит только записи mode = "live" своего счёта; теневые (shadow) — только админка.
 * Суммы — numeric(14,3) в кредитах: число, у генерации — целое, у диалога по токенам (позже) — дробное.
 */

/** Вид партии (9.2.1). Порядок списания: bonus, promo → subscription → pack → adjust */
export type CreditLotKind = "bonus" | "promo" | "subscription" | "pack" | "adjust";
/** Тип записи журнала: grant +, reserve −, charge 0 (факт — в note/resources), release +, expire −, adjust ± */
export type CreditEntry = "grant" | "reserve" | "charge" | "release" | "expire" | "adjust";
export type CreditMode = "live" | "shadow";
/** Операция с ценой (api/billing/credit_prices.json); диалог и Ядро знаний — позже тем же механизмом */
export type CreditOperation = "generation.assembly" | "generation.component" | (string & {});

export interface CreditAccountRef {
  /** user — личный счёт; team — общий счёт команды «Бюро» (9.2.5) */
  kind: "user" | "team";
  team_id: string | null;
}

export interface CreditKindBalance {
  kind: CreditLotKind;
  available: number;
  /** Ближайший срок сгорания партий этого вида; null — бессрочно */
  nearest_expiry: string | null;
}

export interface CreditLot {
  id: string;
  kind: CreditLotKind;
  amount: number;
  remaining: number;
  held: number;
  expires_at: string | null;
}

/** GET /v1/credits/balance. Учёт выключен — ledger_enabled: false и нули */
export interface CreditBalance {
  ledger_enabled: boolean;
  /** CREDITS_ENFORCE: при нехватке запуск получает 402 credits_insufficient */
  enforced: boolean;
  /** Раздел «Кредиты» в профиле: CREDITS_LEDGER && CREDITS_ESTIMATE_VISIBLE; false — раздела нет */
  visible: boolean;
  account: CreditAccountRef | null;
  available: number;
  held: number;
  by_kind: CreditKindBalance[];
  lots: CreditLot[];
  price_list: { version: string; status: "draft" | "approved" | (string & {}) } | null;
}

/** Сырые замеры факта в charge.resources (4.4): пересчёт по утверждённым ценам без новых данных.
 *  llm и calc.rates пользователю не отдаются — только finance/superadmin. */
export interface CreditResources {
  duration_s?: number | null;
  wall_s?: number | null;
  queue_s?: number | null;
  cpu_s?: number | null;
  cpu_basis?: "process" | "none" | null;
  cores?: number | null;
  cpu_core_h?: number | null;
  gpu_h?: number | null;
  llm?: { calls?: number; in?: number; out?: number; cached?: number; reasoning?: number;
    by_model?: Record<string, { calls?: number; in?: number; out?: number }> } | null;
  steps_ms?: Record<string, number> | null;
  parts?: number | null;
  product_id?: string | null;
  files_bytes?: Record<string, number> | null;
  fem?: { level2?: boolean; level2_job_id?: string | null; fem_l1?: unknown } | null;
  /** Расчёт по формуле 4.2: cost — себестоимость, min — нижняя граница; rates — только админке */
  calc?: { cost?: number; min?: number; rates?: Record<string, number> } | null;
  /** Итог списания (= charge в кредитах) */
  fact?: number | null;
  /** Факт по формуле больше резерва — разница для калибровки (без доплаты) */
  overrun?: number | null;
}

/** Запись журнала (5.1) */
export interface CreditLedgerItem {
  id: number;
  at: string;
  entry: CreditEntry;
  /** Со знаком: + пришло, − ушло; у charge — 0 (факт — в resources.fact и note) */
  amount: number;
  mode: CreditMode;
  lot_id: string | null;
  lot_kind: CreditLotKind | null;
  job_id: string | null;
  conversation_id: string | null;
  project_id: string | null;
  operation: CreditOperation | null;
  /** Кто запустил: u:<id>; участник «Бюро» видит только свои записи, владелец — все */
  actor_owner: string | null;
  price_list_version: string | null;
  resources: CreditResources | null;
  note: string | null;
}

/** GET /v1/credits/ledger: сортировка по id убыванию; следующая страница — ?before_id=<next_before_id> */
export interface CreditLedgerPage {
  ledger_enabled: boolean;
  items: CreditLedgerItem[];
  next_before_id: number | null;
}

export interface CreditLedgerArgs {
  from?: string;
  to?: string;
  entry?: CreditEntry;
  conversation_id?: string;
  project_id?: string;
  before_id?: number;
  /** ≤ 200 */
  limit?: number;
}

/** 402 при запуске генерации (только features.credits_enforced): «Не хватает кредитов», покупки пока нет — без кнопки;
 *  задание не создано, квота генераций не потрачена. 503 credits_unavailable — сбой учёта при ENFORCE. */
export interface CreditsInsufficient {
  code: "credits_insufficient";
  message?: string;
  required: number;
  available: number;
  operation: CreditOperation;
}

/** generation_report.launch.actual.credits — «оценка → факт» в паспорте, только при credits_estimate_visible */
export interface LaunchActualCredits {
  mode: CreditMode;
  reserved: number;
  charged: number;
  released: number;
}
