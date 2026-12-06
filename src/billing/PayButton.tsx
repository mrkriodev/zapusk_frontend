import { useEffect, useId, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Clock, CreditCard, LogIn, Minus, Plus, ShieldCheck, X } from "lucide-react";
import { authStore, useAuth } from "../auth/authStore";
import { t } from "../i18n/i18n";
import { useCreatePaymentMutation, useGetAccountPlansQuery } from "../api/repository/BillingApi";
import { errorCode, errorStatus } from "../api/repository/ListingsApi";
import type { AccountPlans, CreatePaymentBody, PlanAddon, PlanInfo } from "../types/apiTypes/BillingTypes";
import { compact, fmt, rub, rubles } from "../pricing/format";
import { canAutorenew, SEAT_ADDON, sitePath } from "./billing";
import { BILLING_FLAG } from "./useDownloadPurchase";

// T179: кнопка «Оплатить» для тарифов и пакетов (СБП Газпромбанка). Одна на /account/plan и /pricing:
//   <PayButton plan="pro" />, <PayButton plan="pro_year" />, <PayButton addon="generation_pack" />,
//   <PayButton addon="bureau_seat" /> — докупить места к действующему «Бюро» (quantity).
// Активна, только когда включены оба флага: VITE_BILLING_ENABLED в сборке и billing_enabled на сервере;
// закрыта ли оплата тарифа (pay_hold) — решает сервер. Иначе — прежняя «Оплата скоро».
// Контракт: backend T179, раздел 4 (POST /v1/billing/payments).

const btn = "inline-flex w-full items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-medium transition-colors";

export type Purchase =
  | { kind: "plan"; plan: PlanInfo }
  | { kind: "addon"; addon: PlanAddon };

const addonPrice = (a: PlanAddon) => rubles(a.price_kopecks, a.price_rub);

function resolve(data: AccountPlans | undefined, plan?: string, addon?: string): Purchase | null {
  if (!data) return null;
  if (addon) {
    const a = data.addons?.find((x) => x.id === addon);
    return a ? { kind: "addon", addon: a } : null;
  }
  const p = data.plans.find((x) => x.id === plan);
  if (!p || !p.paid || p.pay_hold) return null;
  return { kind: "plan", plan: p };
}

export function PaySoonButton() {
  return (
    <div data-testid="plan-pay-soon">
      <button type="button" disabled className={`${btn} cursor-not-allowed bg-panel-3 text-muted`}>
        <Clock className="h-4 w-4" strokeWidth={1.8} />{t("Оплата скоро")}
      </button>
      <p className="mt-2 text-center text-xs text-muted">{t("Приём оплаты подключим позже.")}</p>
    </div>
  );
}

export default function PayButton({ plan, addon, label }: { plan?: string; addon?: string; label?: string }) {
  const { token } = useAuth();
  const { data } = useGetAccountPlansQuery(undefined, { skip: !BILLING_FLAG });
  const [open, setOpen] = useState(false);
  const item = resolve(data, plan, addon);

  if (!BILLING_FLAG || !data?.billing_enabled || !item) return <PaySoonButton />;
  if (!token) {
    return (
      <button type="button" data-testid="plan-pay-login" onClick={() => authStore.openDialog("login")} className={`${btn} bg-accent-strong text-white hover:bg-accent-strong-hover`}>
        <LogIn className="h-4 w-4" strokeWidth={1.8} />{t("Войдите, чтобы оплатить")}
      </button>
    );
  }
  const text = label ?? (item.kind === "addon" && item.addon.id === SEAT_ADDON
    ? t("Добавить места")
    : t("Оплатить {sum}", { sum: rub(item.kind === "addon" ? addonPrice(item.addon) : item.plan.price_rub) }));
  return (
    <div data-testid="plan-pay" data-product={item.kind === "addon" ? item.addon.id : item.plan.id}>
      <button type="button" onClick={() => setOpen(true)} className={`${btn} bg-accent-strong text-white hover:bg-accent-strong-hover`}>
        <CreditCard className="h-4 w-4" strokeWidth={1.8} />{text}
      </button>
      {open && <CheckoutDialog item={item} plans={data} onClose={() => setOpen(false)} />}
    </div>
  );
}

function purchaseTitle(item: Purchase): string {
  if (item.kind === "plan") return t("Тариф {plan}", { plan: t(item.plan.title) });
  if (item.addon.id === SEAT_ADDON) return t("Дополнительные места в «Бюро»");
  return t("Пакет {n} генераций", { n: fmt(item.addon.generations) });
}

function periodLine(item: Purchase): string {
  if (item.kind === "addon") {
    if (item.addon.id === SEAT_ADDON) {
      const vars = { price: rub(addonPrice(item.addon)), n: fmt(item.addon.period_days ?? 30), g: fmt(item.addon.generations) };
      return item.addon.llm_tokens
        ? t("{price} за место на {n} дней, +{g} генераций и +{tk} токенов к квоте команды", { ...vars, tk: compact(item.addon.llm_tokens) })
        : t("{price} за место на {n} дней, +{g} генераций к квоте команды", vars);
    }
    return item.addon.validity_months ? t("Действует {n} мес. с даты оплаты", { n: fmt(item.addon.validity_months) }) : t("Без срока действия");
  }
  const days = item.plan.total_days ?? item.plan.period_days ?? 30;
  return days >= 360 ? t("{n} дней с даты оплаты, без автопродления", { n: fmt(days) }) : t("{n} дней с даты оплаты", { n: fmt(days) });
}

const INN_RE = /^(\d{10}|\d{12})$/;

/** Окно оформления: сумма, срок, обязательная галочка оферты, отдельная неотмеченная — автопродления
 *  (только месячные тарифы, со своей версией согласия), оплата от организации с ИНН. */
export function CheckoutDialog({ item, plans, onClose }: { item: Purchase; plans: AccountPlans; onClose: () => void }) {
  const navigate = useNavigate();
  const ids = useId();
  const [create, { isLoading }] = useCreatePaymentMutation();
  const [offer, setOffer] = useState(false);
  const [autorenew, setAutorenew] = useState(false);
  const seat = item.kind === "addon" && item.addon.id === SEAT_ADDON;
  // «Бюро» и доп. места — только от организации или ИП (п. 4.3 оферты): отметка включена и не снимается, ИНН обязателен
  const businessOnly = seat || (item.kind === "plan" && item.plan.id === "bureau");
  const [legalPick, setLegal] = useState(false);
  const legal = businessOnly || legalPick;
  const [inn, setInn] = useState("");
  const maxQty = item.kind === "addon" ? item.addon.max_quantity ?? 20 : 1;
  const [qty, setQty] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const showAutorenew = item.kind === "plan" && canAutorenew(item.plan, plans);
  const offerUrl = sitePath(plans.offer?.url || "/legal/offer");
  const refundUrl = sitePath(plans.offer?.refund_url || "/legal/refund");
  const autorenewUrl = sitePath(plans.autorenew_terms?.url || "/legal/offer#autorenewal");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !isLoading && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, isLoading]);

  const unit = item.kind === "addon" ? addonPrice(item.addon) : item.plan.price_rub;
  const total = unit * (seat ? qty : 1);
  const innBad = legal && !INN_RE.test(inn);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offer || isLoading) return;
    if (innBad) { setError(t("ИНН — 10 цифр для организации или 12 для ИП.")); return; }
    setError(null);
    const body: CreatePaymentBody = item.kind === "plan"
      ? { product: "plan", plan: item.plan.id, accept_offer: true, autorenew: showAutorenew && autorenew }
      : seat
        ? { product: "addon", addon: SEAT_ADDON, quantity: qty, accept_offer: true, autorenew: false }
        : { product: "generation_pack", accept_offer: true, autorenew: false };
    if (plans.offer?.version) body.offer_version = plans.offer.version;
    if (body.autorenew && plans.autorenew_terms?.version) body.autorenew_consent_version = plans.autorenew_terms.version;
    if (legal) { body.payer_type = "legal"; body.payer_inn = inn; }
    body.return_url = `${window.location.origin}/account/plan`;
    try {
      const payment = await create(body).unwrap();
      navigate(`/billing/pay/${encodeURIComponent(payment.id)}`);
    } catch (err) {
      const code = errorCode(err);
      const status = errorStatus(err);
      const detail = (err as { data?: { detail?: { payment_id?: string } } })?.data?.detail;
      if (code === "payment_in_progress" && detail?.payment_id) navigate(`/billing/pay/${encodeURIComponent(detail.payment_id)}`);
      else if (status === 401) setError(t("Войдите в аккаунт, чтобы оплатить."));
      else if (code === "offer_version_mismatch") setError(t("Условия оферты обновились. Обновите страницу и примите новую редакцию."));
      else if (code === "offer_not_accepted") setError(t("Чтобы оплатить, примите условия оферты."));
      else if (code === "autorenew_consent_required") setError(t("Условия автопродления обновились. Обновите страницу и отметьте согласие ещё раз."));
      else if (code === "autorenew_active") setError(t("Автопродление уже включено для текущей подписки. Снимите галочку и попробуйте ещё раз."));
      else if (code === "autorenew_not_available") setError(t("Для этой покупки автопродление недоступно. Снимите галочку и попробуйте ещё раз."));
      else if (code === "business_payer_required") setError(t("«Бюро» и дополнительные места оплачиваются только от организации или ИП. Укажите ИНН."));
      else if (code === "invalid_inn" || code === "inn_required") setError(t("Проверьте ИНН: 10 цифр для организации или 12 для ИП."));
      // 422 too_many_seats: сервер ограничивает места команды — seats + extra + quantity ≤ 100 (и quantity ≤ max_quantity)
      else if (code === "too_many_seats") setError(t("Столько мест подключить нельзя: в команде «Бюро» не больше 100 мест вместе с дополнительными. Уменьшите количество."));
      else if (code === "plan_term_ended") setError(t("Докупить место можно после продления тарифа."));
      else if (code === "plan_required") setError(t("Дополнительные места можно купить только при действующем тарифе «Бюро»."));
      else if (code === "team_owner_only" || status === 403) setError(t("Места докупает владелец команды."));
      else if (code === "billing_disabled" || status === 404) setError(t("Оплата сейчас недоступна. Попробуйте позже."));
      else if (status === "FETCH_ERROR" || status === "TIMEOUT_ERROR") setError(t("Нет связи с сервером. Попробуйте ещё раз."));
      else setError(t("Не удалось создать платёж. Попробуйте ещё раз."));
    }
  };

  const box = "mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-accent-strong)]";
  const field = "w-full rounded-2xl bg-card px-4 py-2.5 text-[15px] text-ink ring-1 ring-line placeholder:text-subtle focus:outline-none focus:ring-accent/60";
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/35" onClick={isLoading ? undefined : onClose} />
      <form role="dialog" aria-modal="true" aria-labelledby={`${ids}-title`} data-testid="checkout" noValidate onSubmit={submit}
        className="thin-scroll relative max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-3xl bg-card p-6 text-left shadow-[0_24px_64px_rgb(0_0_0/0.18)]">
        <button type="button" onClick={onClose} disabled={isLoading} aria-label={t("Закрыть")} className="absolute right-4 top-4 flex h-7 w-7 items-center justify-center rounded-full bg-ink-2 text-surface transition-colors hover:bg-ink">
          <X className="h-4 w-4" />
        </button>
        <h2 id={`${ids}-title`} className="mb-1 pr-8 text-xl font-medium tracking-tight text-ink">{t("Оформление оплаты")}</h2>
        <p className="mb-5 pr-6 text-sm text-muted">{t("Оплата через Систему быстрых платежей (СБП)")}</p>

        <div className="mb-4 rounded-2xl bg-panel px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink [overflow-wrap:anywhere]">{purchaseTitle(item)}</p>
              <p className="mt-0.5 text-xs text-muted">{periodLine(item)}</p>
            </div>
            <p data-testid="checkout-total" className="shrink-0 text-lg font-semibold tabular-nums text-ink">{rub(total)}</p>
          </div>
          {seat && (
            <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
              <p id={`${ids}-qty`} className="text-sm text-ink">{t("Количество мест")}</p>
              <div role="group" aria-labelledby={`${ids}-qty`} className="flex shrink-0 items-center gap-1 rounded-full bg-card p-1 ring-1 ring-line-strong">
                <button type="button" aria-label={t("Меньше")} disabled={qty <= 1} onClick={() => setQty((n) => Math.max(1, n - 1))}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-ink enabled:hover:bg-panel-2 disabled:opacity-40"><Minus className="h-3.5 w-3.5" /></button>
                <output data-testid="checkout-qty" aria-live="polite" className="w-6 text-center text-sm font-medium tabular-nums text-ink">{qty}</output>
                <button type="button" aria-label={t("Больше")} disabled={qty >= maxQty} onClick={() => setQty((n) => Math.min(maxQty, n + 1))}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-ink enabled:hover:bg-panel-2 disabled:opacity-40"><Plus className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          )}
          {seat && <p data-testid="checkout-seat-prorata" className="mt-2 text-xs text-muted">{t("Если место подключается не в первый день периода «Бюро», плата считается пропорционально оставшимся дням, включая день подключения (п. 9.5 оферты). Точную сумму покажет экран оплаты.")}</p>}
          {plans.vat_pct ? <p className="mt-2 text-xs text-muted">{t("В том числе НДС {p}%", { p: fmt(plans.vat_pct) })}</p> : null}
        </div>

        <label className="mb-3 flex items-start gap-2.5 text-sm text-ink-2">
          <input type="checkbox" data-testid="checkout-offer" required checked={offer} onChange={(e) => setOffer(e.target.checked)} className={box} />
          <span>
            {t("Принимаю условия")}{" "}
            <Link to={offerUrl} target="_blank" className="font-medium text-accent-text hover:underline">{t("публичной оферты")}</Link>{" "}
            {t("и")}{" "}
            <Link to={refundUrl} target="_blank" className="font-medium text-accent-text hover:underline">{t("правил возврата")}</Link>
          </span>
        </label>
        {showAutorenew && (
          <label className="mb-3 flex items-start gap-2.5 text-sm text-ink-2">
            <input type="checkbox" data-testid="checkout-autorenew" checked={autorenew} onChange={(e) => setAutorenew(e.target.checked)} className={box} />
            <span>
              {t("Продлевать автоматически каждые 30 дней")}{" "}
              <Link to={autorenewUrl} target="_blank" className="text-accent-text hover:underline">{t("(условия автопродления)")}</Link>
              <span className="mt-0.5 block text-xs text-muted">{t("Списание {sum} через СБП в день окончания периода. За 3 дня пришлём письмо. Отключить можно в любой момент в кабинете.", { sum: rub(unit) })}</span>
            </span>
          </label>
        )}
        <label className="mb-3 flex items-start gap-2.5 text-sm text-ink-2">
          <input type="checkbox" data-testid="checkout-legal" checked={legal} disabled={businessOnly} onChange={(e) => setLegal(e.target.checked)} className={box} />
          <span>
            {t("Оплата от организации или ИП")}
            {businessOnly && <span data-testid="checkout-business-only" className="mt-0.5 block text-xs text-muted">{t("«Бюро» и дополнительные места оплачиваются только от организации или ИП (п. 4.3 оферты).")}</span>}
          </span>
        </label>
        {legal && (
          <div className="mb-3 pl-6">
            <label htmlFor={`${ids}-inn`} className="mb-1 block text-xs text-muted">{t("ИНН плательщика")}</label>
            <input id={`${ids}-inn`} data-testid="checkout-inn" inputMode="numeric" maxLength={12} value={inn} aria-invalid={innBad && inn.length > 0}
              onChange={(e) => setInn(e.target.value.replace(/\D/g, ""))} className={field} />
            <p className="mt-1 text-xs text-muted">{t("Для организаций и ИП деньги за текущий период не возвращаются — см. правила возврата.")}</p>
          </div>
        )}

        {error && <p role="alert" className="mb-3 text-sm text-danger">{error}</p>}

        <button type="submit" data-testid="checkout-submit" disabled={!offer || isLoading || (businessOnly && !INN_RE.test(inn))}
          className={`${btn} mt-2 bg-accent-strong text-white enabled:hover:bg-accent-strong-hover disabled:cursor-not-allowed disabled:opacity-50`}>
          <ShieldCheck className="h-4 w-4" strokeWidth={1.8} />{isLoading ? t("Создаём платёж…") : t("Перейти к оплате {sum}", { sum: rub(total) })}
        </button>
        {!offer && <p className="mt-2 text-center text-xs text-muted">{t("Отметьте согласие с офертой, чтобы продолжить.")}</p>}
      </form>
    </div>
  );
}
