import { ApiError } from "./api";

/**
 * Платежи (T179): оплата тарифов через СБП, возвраты, ручное начисление.
 * Контракт: T179_plan_contract.md, раздел 5 (backend_security_dev, 06.12; бэкенд — feature/t179-admin):
 *   GET  /admin/billing/status                       — флаг billing_enabled и права; отвечает всегда
 *   GET  /admin/billing/payments, /payments/{id}     — список и карточка
 *   POST /admin/billing/payments/{id}/refunds        — заявление на возврат
 *   GET  /admin/billing/refunds                      — очередь возвратов
 *   POST /admin/billing/refunds/{id}/calculate|approve|reject
 *   GET|POST /admin/billing/grants, POST /grants/{id}/confirm — ручные начисления («два ключа» — по решению)
 *   GET  /admin/billing/subscriptions, POST /subscriptions/{id}/cancel
 *   GET  /admin/billing/plans                        — каталог для формы начисления (тот же plans_payload, что /account/plans)
 * Остальные ручки при выключенном флаге → 404 billing_disabled.
 */

export type PayStatus = "pending" | "succeeded" | "canceled" | "failed" | "expired" | "refunded" | "partially_refunded";
export type Product = "plan" | "model_download" | "generation_pack" | "addon" | "grant";
export type RefundStatus = "requested" | "calculated" | "approved" | "processing" | "succeeded" | "rejected" | "failed";
export type RefundSource = "user_request" | "support" | "duplicate" | "technical" | "autorenew_after_cancel";
export type GrantKind = "plan" | "generation_pack" | "addon";

export type BillingCan = { read: boolean; refund_request: boolean; refund_approve: boolean; grant: boolean; subscription_cancel?: boolean; grant_confirm?: boolean };
export type BillingStatus = { enabled: boolean; provider: string; fiscal?: string; mailer?: string; methods: string[]; can?: BillingCan; grant_two_keys?: boolean };

export type Consent = { version: string; accepted_at: string; ip: string | null };

/** Деньги: основное поле — *_kopecks (целое), *_rub — для показа. */
export type Payment = {
  id: string;
  user_id: string;
  user_email: string | null;
  product: Product;
  plan: string;
  plan_title?: string | null;
  periods: number | null;
  period_days: number | null;
  quantity: number | null;
  addon?: string | null;
  cad_id: string | null;
  amount_kopecks: number;
  amount_rub?: number;
  refunded_kopecks: number;
  refunded_rub?: number;
  currency: "RUB";
  provider: string;
  method: string | null;
  provider_payment_id: string | null;
  status: PayStatus;
  created_at: string;
  paid_at: string | null;
  expires_at?: string | null;
  failure_reason?: string | null;
  plan_applied: boolean;
  refund_open: boolean;
  payer_type?: "individual" | "legal" | null;
  payer_inn?: string | null;
  offer?: Consent | null;
  autorenew_consent?: Consent | null;
  subscription_id?: string | null;
  receipt_status?: string | null;
};

/** kind — из billing_events; список растёт (auto_refund_<source> и др.), неизвестные показываем как есть */
export type PaymentEvent = { at: string; kind: string; status: string | null; actor_email: string | null; note: string | null };
export type Receipt = { id: string; type: "income" | "income_return" | string; provider?: string; amount_kopecks: number; status: string; fiscal_id: string | null; created_at: string; error: string | null };

export type RefundCalc = {
  paid_kopecks?: number;
  already_refunded_kopecks?: number;
  total_days: number | null;
  used_days: number | null;
  used_generations: number | null;
  total_generations: number | null;
  by_days_kopecks?: number | null;
  by_generations_kopecks?: number | null;
  retained_kopecks?: number;
  refund_kopecks: number;
  refund_rub?: number;
  price_per_generation_kopecks?: number | null;
  rule: string;
  rule_text?: string;
  lines: { label: string; amount_kopecks: number; amount_rub?: number }[];
};

export type Refund = {
  id: string;
  payment_id: string;
  user_email: string | null;
  status: RefundStatus;
  source: RefundSource;
  statement: string | null;
  reason: string | null;
  requested_by: string | null;
  requested_at: string;
  calc: RefundCalc | null;
  /** Расчёт с сайта: такие заявления приходят сразу в calculated */
  quote?: RefundCalc | null;
  /** Пользователь не согласен с расчётом сайта: status=requested + quote, нужен ручной разбор */
  dispute?: boolean;
  amount_kopecks: number | null;
  amount_rub?: number | null;
  approved_by: string | null;
  approved_at: string | null;
  rejected_reason: string | null;
  provider_refund_id: string | null;
  revoke_plan: boolean;
  error: string | null;
  receipt?: { status: string; url: string | null } | null;
};

export type PaymentDetail = Payment & { events: PaymentEvent[]; refunds: Refund[]; receipts?: Receipt[] };

export type GrantStatus = "pending" | "confirmed" | "rejected";
export type Grant = {
  id: string;
  user_id: string;
  user_email: string | null;
  kind: GrantKind;
  plan: string | null;
  periods: number | null;
  quantity: number | null;
  reason: string;
  actor_email: string | null;
  created_at: string;
  payment_id: string | null;
  /** Есть только при «двух ключах» (ТЗ 12.10); без поля начисление сразу действует */
  status?: GrantStatus;
  confirmed_by?: string | null;
  confirmed_at?: string | null;
};

export type Subscription = {
  id: string;
  user_email: string | null;
  plan: string;
  status: string;
  next_charge_at: string | null;
  consent_version: string | null;
  consent_at: string | null;
  canceled_at: string | null;
  canceled_via: string | null;
  /** До какого числа действует тариф после отключения автопродления */
  period_end?: string | null;
};

/** /v1/admin/billing/plans = plans_payload() из api/billing/routes.py */
export type PlanOffer = { id: string; title: string; price_rub: number; period_days: number | null; periods: number | null; paid: boolean; seats?: number | null; limits?: { generations?: number } };
export type PlansOut = { plans: PlanOffer[]; addons: { id: string; title: string; generations: number; price_rub: number }[] };

/** Запасной каталог (plans.json v2, 05.12) — пока /admin/billing/plans нет на сервере */
export const FALLBACK_PLANS: PlansOut = {
  plans: [
    { id: "free", title: "FREE", price_rub: 0, period_days: null, periods: 1, paid: false },
    { id: "start", title: "Старт", price_rub: 690, period_days: 30, periods: 1, paid: true },
    { id: "pro", title: "PRO", price_rub: 1990, period_days: 30, periods: 1, paid: true },
    { id: "pro_year", title: "PRO год", price_rub: 19900, period_days: 30, periods: 12, paid: true },
    { id: "bureau", title: "Бюро", price_rub: 29900, period_days: 30, periods: 1, paid: true, seats: 5 },
  ],
  addons: [
    { id: "generation_pack", title: "Пакет 10 генераций", generations: 10, price_rub: 290 },
    { id: "bureau_seat", title: "Доп. место «Бюро»", generations: 150, price_rub: 5382 },
  ],
};

export type Page<T> = { items: T[]; total: number; limit: number; offset: number };
export type PaymentsPage = Page<Payment> & { totals?: { succeeded_kopecks: number; refunded_kopecks: number; count_pending: number } };

type Tone = "neutral" | "success" | "danger" | "warning" | "accent";

export const PAY_STATUS: Record<PayStatus, [string, Tone, string]> = {
  pending: ["Ожидает оплаты", "accent", "Пользователь ещё не подтвердил оплату в банке"],
  succeeded: ["Оплачен", "success", "Деньги получены, тариф или покупка выданы"],
  canceled: ["Отменён", "neutral", "Пользователь отменил оплату или истёк срок"],
  failed: ["Ошибка оплаты", "danger", "Банк или провайдер отклонил платёж"],
  expired: ["Истёк", "neutral", "QR-код СБП не оплатили вовремя"],
  refunded: ["Возвращён", "warning", "Деньги полностью возвращены"],
  partially_refunded: ["Частичный возврат", "warning", "Возвращена часть суммы"],
};
export const PRODUCT: Record<Product, string> = {
  plan: "Тариф",
  model_download: "Скачивание модели",
  generation_pack: "Пакет генераций",
  addon: "Доп. место «Бюро»",
  grant: "Ручное начисление",
};
export const REFUND_STATUS: Record<RefundStatus, [string, Tone, string]> = {
  requested: ["Заявление", "accent", "Нужно рассчитать сумму"],
  calculated: ["Рассчитан", "warning", "Ждёт подтверждения финансиста"],
  approved: ["Подтверждён", "accent", "Возврат подтверждён, отправляем в банк"],
  processing: ["В банке", "accent", "Возврат СБП асинхронный — ждём ответ банка"],
  succeeded: ["Возвращено", "success", "Деньги вернулись пользователю"],
  rejected: ["Отклонён", "neutral", "В возврате отказано"],
  failed: ["Ошибка возврата", "danger", "Банк не провёл возврат"],
};
export const SOURCE: Record<RefundSource, string> = {
  user_request: "Заявление пользователя",
  support: "Обращение в поддержку",
  duplicate: "Двойная оплата",
  technical: "Техническая ошибка",
  autorenew_after_cancel: "Списание после отказа от автопродления",
};
export const EVENT: Record<string, string> = {
  created: "Создан",
  status: "Смена статуса",
  webhook: "Уведомление банка",
  refund: "Возврат",
  grant: "Ручное начисление",
  receipt: "Чек",
  late_success: "Оплата после истечения QR",
  amount_mismatch: "Сумма банка не совпала",
  late_success_after_final: "Оплата после отмены или ошибки",
  duplicate_payment: "Повторная оплата",
  charge_after_cancel: "Списание после отказа от автопродления",
  autorenew_stopped: "Автопродление остановлено",
  binding_cancel_error: "Ошибка отмены привязки СБП",
  plan_expired: "Тариф закончился",
};
export const eventLabel = (kind: string) =>
  EVENT[kind] ?? (kind.startsWith("auto_refund_") ? `Автовозврат: ${SOURCE[kind.slice(12) as RefundSource] ?? kind.slice(12)}` : kind);
/** События, которые требуют внимания: подсвечиваем в карточке платежа */
export const EVENT_ALERT: Record<string, [string, "warning" | "danger"]> = {
  late_success: ["Оплата пришла после истечения QR-кода и засчитана — проверьте, что тариф выдан", "warning"],
  amount_mismatch: ["Сумма от банка не совпала с заказом — платёж ждёт ручного разбора", "danger"],
  late_success_after_final: ["Банк подтвердил оплату после отмены или ошибки — платёж ждёт ручного разбора", "danger"],
  duplicate_payment: ["Повторная оплата при уже оплаченном заказе — оформлен автовозврат", "warning"],
  charge_after_cancel: ["Списание после отказа от автопродления — оформлен полный автовозврат", "warning"],
  binding_cancel_error: ["Не удалось отменить привязку СБП — проверьте, что списаний больше не будет", "danger"],
};
export const GRANT_KIND: Record<GrantKind, string> = { plan: "Тариф", generation_pack: "Пакет генераций", addon: "Доп. место «Бюро»" };
export const GRANT_STATUS: Record<GrantStatus, [string, Tone]> = { pending: ["Ждёт второго ключа", "warning"], confirmed: ["Действует", "success"], rejected: ["Отклонено", "neutral"] };
export const RECEIPT_STATUS: Record<string, string> = { pending: "Формируется", sent: "Отправлен в ОФД", done: "Пробит", failed: "Ошибка" };
export const METHOD: Record<string, string> = { sbp: "СБП", card: "Карта", mock: "Тестовый провайдер" };
export const PROVIDER: Record<string, string> = { gpb_sbp_stub: "Газпромбанк СБП (заглушка)", gpb_sbp: "Газпромбанк СБП", mock: "тестовый провайдер" };

export const OPEN_REFUND: RefundStatus[] = ["requested", "calculated", "approved", "processing"];

// Во всём разделе — всегда два знака копеек: «1 326,70 ₽», «1 990,00 ₽»
const rubFmt = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 2, minimumFractionDigits: 2 });
export const rub = (v: number | null | undefined) => (v === null || v === undefined ? "—" : rubFmt.format(v));
/** Копейки → «1 234,56 ₽» */
export const kop = (k: number | null | undefined) => (k === null || k === undefined ? "—" : rubFmt.format(k / 100));
/** «1234,5» → 123450 копеек; null — если не число */
export function parseRub(s: string): number | null {
  const n = Number(s.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** Что купили, одной строкой: «PRO · 12 × 30 дн.», «Пакет генераций · 10 шт.» */
export function productLine(p: Pick<Payment, "product" | "plan" | "plan_title" | "periods" | "period_days" | "quantity">) {
  const title = p.plan_title || p.plan?.toUpperCase();
  if (p.product === "plan" || (p.product === "grant" && !p.quantity)) {
    const term = p.period_days ? ` · ${p.periods && p.periods > 1 ? `${p.periods} × ` : ""}${p.period_days} дн.` : "";
    return `${p.product === "grant" ? "Начисление: " : ""}${title}${term}`;
  }
  if (p.product === "addon") return `${PRODUCT.addon}${p.quantity && p.quantity > 1 ? ` · ${p.quantity} шт.` : ""}`;
  if (p.product === "generation_pack" || p.product === "grant") return `${PRODUCT[p.product]} · ${p.quantity ?? "—"} шт.`;
  return PRODUCT[p.product] ?? p.product;
}

/** Права по ролям — запасной вариант, если сервер не прислал can в /status */
export function billingCan(roles: readonly string[] | undefined, st?: BillingStatus | null): BillingCan {
  const has = (...r: string[]) => !!roles?.some((x) => r.includes(x));
  const fallback: BillingCan = {
    read: has("superadmin", "finance", "support"),
    refund_request: has("superadmin", "finance", "support"),
    refund_approve: has("superadmin", "finance"),
    grant: has("superadmin", "finance"),
    subscription_cancel: has("superadmin", "finance", "support"),
  };
  const can = { ...fallback, ...st?.can };
  // второй ключ ручного начисления — у тех же, кто начисляет (сервер проверит, что это другой сотрудник)
  if (can.grant_confirm === undefined) can.grant_confirm = can.grant;
  return can;
}

export const idemKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

export const billingErrorText = (e: unknown) => {
  if (e instanceof ApiError) {
    const m: Record<string, string> = {
      billing_disabled: "Оплата выключена: флаг billing_enabled",
      payment_not_found: "Платёж не найден",
      refund_not_found: "Возврат не найден",
      refund_open: "По платежу уже есть открытый возврат",
      not_refundable: "Этот платёж нельзя вернуть: он не оплачен или уже возвращён",
      amount_exceeds: "Сумма больше, чем можно вернуть",
      same_actor: "Подтвердить должен другой сотрудник — не тот, кто создал заявление или начисление",
      quote_expired: "Расчёт устарел: расход изменился — пересчитайте",
      grant_not_found: "Начисление не найдено",
      subscription_not_found: "Подписка не найдена",
      already_canceled: "Подписка уже отключена",
      bad_status: "Статус возврата уже изменился — обновите страницу",
      user_not_found: "Пользователь не найден",
      plan_not_found: "Тариф не найден",
      business_payer_required: "«Бюро» и места — только для организации или ИП",
      pack_expired: "Срок пакета генераций истёк",
      provider_unavailable: "Провайдер СБП недоступен — попробуйте позже",
      forbidden: "Нет прав на это действие",
      forbidden_role: "Нет прав на это действие",
      reason_required: "Укажите причину — не короче 10 символов",
      idempotency_conflict: "Запрос с этим ключом уже отправлен с другими данными — закройте окно и повторите",
    };
    return m[e.code] ?? (e.status === 403 ? m.forbidden : e.message);
  }
  return e instanceof Error ? e.message : String(e);
};
