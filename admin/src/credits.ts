/**
 * Кредиты в админке (ТЗ 9.2.6): журнал всех счетов (в том числе теневые записи), начисление и сверка.
 * Контракт: zapusk docs/contracts/credits_ledger.md (ветка feature/credits-ledger), разделы 5.1–5.4, 6, 7:
 *   GET  /admin/credits/ledger     — все счета, mode live | shadow; фильтры account_id, mode, entry, from, to,
 *                                    conversation_id, project_id; курсор before_id → next_before_id; ?format=csv
 *   POST /admin/credits/grant      — начисление или корректировка: причина, 2FA (totp_code), request_id;
 *                                    201 created: true, повтор request_id — 200 с той же записью (created: false)
 *   GET  /admin/credits/reconcile  — сверка: сумма журнала live = Σ remaining партий; висящие резервы старше TTL
 * Роли: finance, superadmin; остальным — 403 forbidden. Второго ключа нет (решение 15.12).
 */
import { ApiError } from "./api";
import type { Role } from "./types";

export const CREDITS_ROLES: Role[] = ["superadmin", "finance"];

export type CreditLotKind = "bonus" | "promo" | "subscription" | "pack" | "adjust";
export type CreditEntry = "grant" | "reserve" | "charge" | "release" | "expire" | "adjust";
export type CreditMode = "live" | "shadow";
export type GrantKind = "bonus" | "adjust";
/** credit — начисляет партию; debit — списывает с доступного остатка (только kind = adjust) */
export type GrantDirection = "credit" | "debit";

/** Полные resources (4.4): с llm и calc.rates — админке видны */
export type AdminCreditResources = {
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
  calc?: { cost?: number; min?: number; rates?: Record<string, number> } | null;
  fact?: number | null;
  overrun?: number | null;
};

/** Запись журнала (5.1) — в админском журнале ещё account_id */
export type AdminCreditLedgerItem = {
  id: number;
  at: string;
  account_id: string;
  entry: CreditEntry;
  /** Со знаком; у charge — 0, факт в resources.fact и note */
  amount: number;
  mode: CreditMode;
  lot_id: string | null;
  lot_kind: CreditLotKind | null;
  job_id: string | null;
  conversation_id: string | null;
  project_id: string | null;
  operation: string | null;
  actor_owner: string | null;
  price_list_version: string | null;
  resources: AdminCreditResources | null;
  note: string | null;
};

export type AdminCreditLedgerPage = { ledger_enabled: boolean; items: AdminCreditLedgerItem[]; next_before_id: number | null };

export type AdminCreditLedgerArgs = {
  account_id?: string;
  mode?: CreditMode;
  entry?: CreditEntry;
  from?: string;
  to?: string;
  conversation_id?: string;
  project_id?: string;
  before_id?: number;
  limit?: number;
};

/** Тело POST /admin/credits/grant (5.3). Ровно один получатель: user_id или team_id */
export type CreditGrantRequest = ({ user_id: string; team_id?: never } | { team_id: string; user_id?: never }) & {
  /** Всегда > 0; знак — direction */
  amount: number;
  kind: GrantKind;
  direction: GrantDirection;
  /** Срок партии — только для credit */
  expires_in_days?: number | null;
  /** 3–500 символов, пишется в admin_audit (credits.grant) */
  reason: string;
  /** uuid запроса: повтор с тем же id — 200 с той же записью */
  request_id: string;
  /** Код TOTP сотрудника (окно ±1 шаг) */
  totp_code: string;
};

/** Баланс счёта получателя — как /credits/balance без флагов */
export type CreditAccountBalance = {
  account: { kind: "user" | "team"; team_id: string | null } | null;
  available: number;
  held: number;
  by_kind: { kind: CreditLotKind; available: number; nearest_expiry: string | null }[];
  lots: { id: string; kind: CreditLotKind; amount: number; remaining: number; held: number; expires_at: string | null }[];
  price_list: { version: string; status: string } | null;
};

/** 201 — created: true; повтор request_id — 200, created: false, новой партии и записи нет */
export type CreditGrantResponse = { entry: AdminCreditLedgerItem; created: boolean; balance: CreditAccountBalance };

/** Сверка (5.2): строка с ok: false — сумма журнала live ≠ Σ remaining партий; общий ok — расхождений нет */
export type CreditReconcile = {
  ledger_enabled: boolean;
  enforced: boolean;
  ok: boolean;
  accounts: { account_id: string; ledger_sum: number; lots_remaining: number; ok: boolean }[];
  /** Резервы held старше ROCKET_CREDITS_HOLD_TTL_H; тик вернёт их, если задание завершено или пропало */
  stale_holds: { job_id: string | null; mode: CreditMode; amount: number; created_at: string }[];
};

/** Коды ошибок ручек кредитов (5.4) → текст для админа */
export const CREDIT_ERRORS: Record<string, string> = {
  totp_required: "Введите код из приложения 2FA.",
  totp_invalid: "Код 2FA неверный или устарел. Введите новый код.",
  totp_session_required: "Начислять кредиты можно только из личной сессии сотрудника с 2FA, не служебным токеном.",
  credits_ledger_disabled: "Учёт кредитов выключен (CREDITS_LEDGER). Начисление недоступно.",
  credits_insufficient: "На счёте недостаточно кредитов для такого списания.",
  forbidden: "Работать с кредитами может только финансовый контролёр или суперадминистратор.",
  reason_required: "Укажите причину: от 3 до 500 символов.",
  owner_required: "Укажите одного получателя: пользователя или команду.",
  invalid_amount: "Сумма должна быть больше нуля и меньше 100 000 000 000.",
  /** Повтор request_id с другим телом (follow-up #230): прошлый запрос с этим номером уже выполнен с другими данными */
  credits_request_conflict:
    "Этот запрос уже выполнен с другими данными (сумма, направление или получатель). Проверьте журнал: если начисления там нет, нажмите ещё раз — уйдёт как новый запрос.",
  /** 422 валидации FastAPI (detail — массив): сумма вне границ NUMERIC(14,3) и прочие поля */
  http_422: "Сервер не принял данные: сумма должна быть больше нуля и меньше 100 000 000 000, срок — целым числом дней.",
  invalid_direction: "Списывать можно только корректировкой, не бонусом.",
};

/** Граница суммы начисления (follow-up #230: amount < 1e11, иначе 422) */
export const GRANT_AMOUNT_MAX = 1e11;

/** Суммы numeric(14,3): у генерации целые, у диалога по токенам — дробные */
export const credits = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toLocaleString("ru-RU", { maximumFractionDigits: 3 }));
export const signed = (v: number) => (v > 0 ? `+${credits(v)}` : v < 0 ? `−${credits(-v)}` : "0");

export const ENTRY_LABEL: Record<CreditEntry, string> = {
  grant: "Начисление",
  reserve: "Резерв",
  charge: "Списание",
  release: "Возврат резерва",
  expire: "Сгорание",
  adjust: "Корректировка",
};

export const OPERATION_LABEL: Record<string, string> = {
  "generation.assembly": "Генерация сборки",
  "generation.component": "Генерация детали",
};

/** Текст ошибки ручек кредитов (5.4): словарём по коду, иначе сообщение сервера */
export const creditErrorText = (e: unknown) =>
  e instanceof ApiError ? (CREDIT_ERRORS[e.code] ?? e.message) : e instanceof Error ? e.message : String(e);


/** Один запуск в журнале (5.1): резерв, списание и возврат с общим job_id и режимом. Сервер пишет charge с amount = 0
 *  и факт в resources.fact; пользователю важен итог — «−факт из резерва», а пара резерв/возврат — подробности. */
export type LedgerRun<T> = {
  key: string;
  items: T[];
  /** charged — списано по факту; held — резерв ещё стоит; released — резерв возвращён целиком (упало, отменено);
   *  partial — загружена не вся группа (страница оборвалась до резерва), вывода не делаем */
  state: "charged" | "held" | "released" | "partial";
  /** Итог для показа: −факт, −резерв (held), 0 (released); у partial не показывается */
  amount: number;
  reserved: number;
  released: number;
  head: T;
};
export type LedgerRow<T> = { type: "entry"; item: T } | { type: "run"; run: LedgerRun<T> };

type RunItem = { id: number; entry: CreditEntry; amount: number; mode: string; job_id: string | null; resources?: { fact?: number | null } | null };
const RUN_ENTRIES: CreditEntry[] = ["reserve", "charge", "release"];

/** Группирует записи загруженных страниц по запуску; порядок — по самой новой записи запуска. Запуск, разрезанный
 *  границей страницы, — partial до «Показать ещё», потом склеивается. */
export function groupLedger<T extends RunItem>(items: T[]): LedgerRow<T>[] {
  const rows: LedgerRow<T>[] = [];
  const runs = new Map<string, LedgerRun<T>>();
  for (const item of items) {
    if (!item.job_id || !RUN_ENTRIES.includes(item.entry)) {
      rows.push({ type: "entry", item });
      continue;
    }
    const key = `${item.mode}:${item.job_id}`;
    let run = runs.get(key);
    if (!run) {
      run = { key, items: [], state: "held", amount: 0, reserved: 0, released: 0, head: item };
      runs.set(key, run);
      rows.push({ type: "run", run });
    }
    run.items.push(item);
  }
  for (const run of runs.values()) {
    const charge = run.items.find((e) => e.entry === "charge");
    run.reserved = -run.items.filter((e) => e.entry === "reserve").reduce((s, e) => s + e.amount, 0);
    run.released = run.items.filter((e) => e.entry === "release").reduce((s, e) => s + e.amount, 0);
    run.head = charge ?? run.items[0];
    const hasReserve = run.items.some((e) => e.entry === "reserve");
    // Журнал идёт от новых к старым, резерв — самая ранняя запись запуска: пока он не загружен, группа может быть
    // без charge или без части возвратов (ревью #273: обрыв между charge и release давал «резерв возвращён целиком»).
    // Возврат без списания меньше резерва — тоже неполные данные: charge где-то не дошёл.
    if (!hasReserve || (!charge && run.released > 0 && run.released < run.reserved)) {
      run.state = "partial";
      run.amount = 0;
    } else if (charge) {
      run.state = "charged";
      const fact = charge.resources?.fact ?? (run.reserved ? run.reserved - run.released : null);
      run.amount = fact == null ? 0 : -fact;
    } else if (run.released > 0) {
      run.state = "released";
      run.amount = 0;
    } else {
      run.state = "held";
      run.amount = -run.reserved;
    }
  }
  return rows;
}
