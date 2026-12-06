import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { BellOff, CalendarClock, ReceiptText, Undo2 } from "lucide-react";
import { getLocale, t } from "../../i18n/i18n";
import {
  useCreateRefundMutation, useDisableAutorenewMutation, useGetRefundablePaymentsQuery, useGetRefundQuoteQuery,
  useGetRefundsQuery, useGetSubscriptionQuery, useSetRenewSeatsMutation,
} from "../../api/repository/BillingApi";
import { errorCode } from "../../api/repository/ListingsApi";
import type { AccountPlans, AccountUsage, Payment, Refund, RefundQuote, Subscription } from "../../types/apiTypes/BillingTypes";
import { fmt, rub, rubles } from "../../pricing/format";
import PayButton from "../../billing/PayButton";
import { PACK_ADDON, SEAT_ADDON } from "../../billing/billing";

// T179: «Подписка» в кабинете — тариф и срок, автопродление (только отключить), докупка пакета и мест «Бюро»,
// заявление на возврат: сумму считает сервер (GET /billing/refunds/quote), пользователь подтверждает галочкой.
// Показывается только при VITE_BILLING_ENABLED=1 и billing_enabled на сервере (решает PlanPage).

const day = (iso: string) => new Date(iso).toLocaleDateString(getLocale(), { day: "numeric", month: "long", year: "numeric" });
const card = "rounded-2xl bg-panel p-4 ring-1 ring-line/70";
const btn = "inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition-colors disabled:opacity-60";

/** Минимальная длина причины возврата — как на сервере (reason_required, ≥ 3 символов) */
const REASON_MIN = 3;

const REFUND_STATUS: Record<string, string> = {
  requested: "Заявление принято",
  calculated: "Ожидает решения",
  approved: "Одобрено, готовим возврат",
  processing: "Банк проводит возврат",
  succeeded: "Деньги возвращены",
  rejected: "Отклонено",
  failed: "Банк не провёл возврат — поддержка разбирается",
};

/** Доп. места «Бюро»: сколько продлить со следующего периода (п. 9.4 оферты) — только уменьшение, без возврата за текущий */
function RenewSeats({ sub }: { sub: Subscription }) {
  const extra = sub.extra_seats ?? 0;
  const [n, setN] = useState(sub.renew_seats ?? extra);
  const [save, saving] = useSetRenewSeatsMutation();
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  if (extra <= 0) return null;
  const changed = n !== (sub.renew_seats ?? extra);
  const step = "flex h-7 w-7 items-center justify-center rounded-full text-ink hover:bg-panel-2 disabled:opacity-40";
  const submit = async () => {
    setMsg(null);
    try {
      await save(n).unwrap();
      setMsg({ kind: "ok", text: t("Сохранено. Со следующего периода продлится мест: {n}.", { n: fmt(n) }) });
    } catch (e) {
      const code = errorCode(e);
      setMsg({ kind: "err", text: code === "autorenew_off" ? t("Автопродление выключено — места не продлятся.")
        : code === "no_extra_seats" ? t("Дополнительных мест нет.")
          : code === "too_many_seats" ? t("Столько мест продлить нельзя.")
            : t("Не удалось сохранить. Попробуйте ещё раз.") });
    }
  };
  return (
    <div data-testid="sub-seats" className="mt-3 rounded-xl bg-card p-3 ring-1 ring-line">
      <p className="text-sm text-ink">{t("Дополнительные места: {n}", { n: fmt(extra) })}</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-muted">{t("Продлить со следующего периода")}</span>
        <div className="flex items-center gap-2">
          <div role="group" aria-label={t("Продлить со следующего периода")} className="flex items-center gap-1 rounded-full bg-panel p-1 ring-1 ring-line-strong">
            <button type="button" aria-label={t("Меньше")} disabled={n <= 0} onClick={() => setN((v) => Math.max(0, v - 1))} className={step}>−</button>
            <span data-testid="sub-seats-renew" className="min-w-6 text-center text-sm tabular-nums text-ink">{n}</span>
            <button type="button" aria-label={t("Больше")} disabled={n >= extra} onClick={() => setN((v) => Math.min(extra, v + 1))} className={step}>+</button>
          </div>
          <button type="button" data-testid="sub-seats-save" disabled={!changed || saving.isLoading} onClick={submit}
            className={`${btn} bg-accent-strong text-white enabled:hover:bg-accent-strong-hover disabled:cursor-not-allowed`}>{t("Сохранить")}</button>
        </div>
      </div>
      {sub.next_amount_breakdown && (
        <p data-testid="sub-seats-next" className="mt-2 text-xs text-ink-2">
          {t("Следующее списание: тариф {plan} + мест {n} × {seat} = {total}", {
            plan: rub(kop(sub.next_amount_breakdown.plan_kopecks)), n: fmt(sub.next_amount_breakdown.seats),
            seat: rub(kop(sub.next_amount_breakdown.seat_kopecks)), total: rub(kop(sub.next_amount_breakdown.total_kopecks)),
          })}
        </p>
      )}
      <p className="mt-2 text-xs text-muted">{t("Отключение действует со следующего периода, плата за текущий не возвращается.")}</p>
      {msg && <p role={msg.kind === "err" ? "alert" : "status"} className={`mt-1 text-xs ${msg.kind === "err" ? "text-danger" : "text-success"}`}>{msg.text}</p>}
    </div>
  );
}

function AutorenewBlock({ endIso }: { endIso: string | null }) {
  const { data: sub, isLoading, isError, refetch } = useGetSubscriptionQuery();
  const [disable, disabling] = useDisableAutorenewMutation();
  const [confirm, setConfirm] = useState(false);
  if (isLoading) return <p className="text-sm text-muted">{t("Загрузка…")}</p>;
  if (isError || !sub) return <p role="alert" className="text-sm text-danger">{t("Не удалось загрузить подписку.")}</p>;
  // Банк не провёл повторы (canceled_via=bank) — доступ до конца льготных дней
  const end = (sub.canceled_via === "bank" && sub.grace_until) || sub.period_end || endIso;
  // Без подписки сервер всё равно отдаёт текущий тариф и срок (PRO год, автопродление не включали)
  const paidNoSub = !sub.active && Boolean(sub.plan && sub.plan !== "free" && end);
  if (!sub.active && !paidNoSub) return <p data-testid="sub-none" className="text-sm text-muted">{t("Платной подписки нет.")}</p>;
  const amount = sub.next_amount_kopecks != null ? rubles(sub.next_amount_kopecks, sub.next_amount_rub) : rubles(sub.amount_kopecks, sub.amount_rub);
  return (
    <div data-testid="sub-active">
      <p className="text-[15px] font-medium text-ink">{t("Тариф {plan}", { plan: sub.plan_title ?? (sub.plan ?? "").toUpperCase() })}</p>
      {end && <p data-testid="sub-period-end" className="mt-0.5 text-sm text-muted">{t("Оплачено до {date}", { date: day(end) })}</p>}
      {sub.status === "past_due" && (
        <p data-testid="sub-past-due" role="alert" className="mt-3 rounded-xl bg-warning-soft px-3 py-2 text-sm text-ink">
          {t("Автосписание не прошло. Повторим попытку в течение 3 дней; если оплата не поступит, тариф сменится на FREE.")}
          {sub.grace_until && <> {t("Доступ сохранится до {date}.", { date: day(sub.grace_until) })}</>}
        </p>
      )}
      {sub.active && sub.autorenew ? (
        <div data-testid="sub-autorenew-on" className="mt-3">
          <p className="flex items-start gap-2 text-sm text-ink-2">
            <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-accent" strokeWidth={1.8} />
            <span>{sub.next_charge_at ? t("Автопродление включено: {date} спишем {sum} через СБП.", { date: day(sub.next_charge_at), sum: rub(amount) }) : t("Автопродление включено.")}</span>
          </p>
          <RenewSeats sub={sub} />
          {!confirm ? (
            <button type="button" data-testid="sub-autorenew-off" onClick={() => setConfirm(true)} className={`${btn} mt-3 bg-panel-2 text-ink hover:bg-panel-3`}>
              <BellOff className="h-4 w-4" strokeWidth={1.8} />{t("Отключить автопродление")}
            </button>
          ) : (
            <div role="alertdialog" aria-label={t("Отключить автопродление?")} className="mt-3 rounded-xl bg-card p-3 ring-1 ring-line">
              <p className="text-sm text-ink">{t("Отключить автопродление? Тариф продолжит действовать до конца оплаченного периода. Включить снова можно только новой оплатой.")}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" data-testid="sub-autorenew-confirm" disabled={disabling.isLoading}
                  onClick={async () => {
                    try { await disable().unwrap(); setConfirm(false); } catch (e) {
                      // уже отключено (письмо, другая вкладка) — просто показываем актуальное состояние
                      if (errorCode(e) === "already_canceled") { setConfirm(false); refetch(); }
                    }
                  }}
                  className={`${btn} bg-accent-strong text-white enabled:hover:bg-accent-strong-hover`}>{t("Отключить")}</button>
                <button type="button" onClick={() => setConfirm(false)} className={`${btn} bg-panel-2 text-ink hover:bg-panel-3`}>{t("Отмена")}</button>
              </div>
              {disabling.isError && errorCode(disabling.error) !== "already_canceled" && <p role="alert" className="mt-2 text-xs text-danger">{t("Не удалось отключить автопродление. Попробуйте ещё раз.")}</p>}
            </div>
          )}
        </div>
      ) : (
        <p data-testid="sub-autorenew-none" data-via={sub.canceled_via ?? undefined} className="mt-3 text-sm text-muted">
          {sub.canceled_via === "bank" && <>{t("Автопродление отключено: банк не провёл повторные списания.")} </>}
          {end ? t("Автопродление выключено. Тариф действует до {date}, списаний не будет.", { date: day(end) }) : t("Автопродление выключено.")}
        </p>
      )}
    </div>
  );
}

function paymentLabel(p: Payment): string {
  const when = p.paid_at ?? p.created_at;
  const title = p.title ?? (p.product === "generation_pack" ? t("Пакет генераций") : t("Тариф {plan}", { plan: (p.plan ?? "").toUpperCase() }));
  return when ? `${title} · ${day(when)}` : title;
}

function RefundStatus({ r }: { r: Refund }) {
  const tone = r.status === "succeeded" ? "text-success" : r.status === "rejected" || r.status === "failed" ? "text-danger" : "text-ink-2";
  return (
    <li data-testid="refund-item" data-status={r.status} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2 text-sm">
      <span className="min-w-0 text-ink">{t("Заявление от {date}", { date: day(r.requested_at) })} · {rub(rubles(r.amount_kopecks, r.amount_rub))}</span>
      <span className={`min-w-0 ${tone}`}>
        {r.dispute && (r.status === "requested" || r.status === "calculated") ? t("Расчёт оспорен — на ручной проверке") : t(REFUND_STATUS[r.status] ?? "Ожидает решения")}{r.status === "rejected" && r.rejected_reason ? `: ${r.rejected_reason}` : ""}
      </span>
    </li>
  );
}

const kop = (k?: number | null) => (k ?? 0) / 100;

function Row({ id, label, value, applied, strong }: { id?: string; label: React.ReactNode; value: number; applied?: boolean; strong?: boolean }) {
  return (
    <div data-testid={id} data-applied={applied ? "1" : undefined} className={`flex items-baseline justify-between gap-3 ${applied ? "rounded-lg bg-accent/10 px-2 py-1 -mx-2" : ""}`}>
      <dt className={`min-w-0 [overflow-wrap:anywhere] ${strong ? "text-ink" : "text-muted"}`}>
        {label}
        {applied && <span className="ml-1.5 whitespace-nowrap rounded-full bg-accent-strong px-1.5 py-px text-[11px] font-medium text-white">{t("применено")}</span>}
      </dt>
      <dd className="shrink-0 tabular-nums text-ink">{rub(value)}</dd>
    </div>
  );
}

/** Расчёт из quote сервера: истёкшие дни периода, израсходованные генерации и какое удержание (большее) применено */
function RefundCalc({ q }: { q: RefundQuote }) {
  const b = q.breakdown;
  const D = b?.total_days ?? q.total_days;
  const d = b?.used_days ?? q.used_days;
  const Q = b?.total_generations;
  const u = b?.used_generations ?? q.used_generations;
  const hasDays = b?.by_days_kopecks != null && D != null;
  const hasGens = b?.by_generations_kopecks != null;
  if (!b || (!hasDays && !hasGens)) {
    return (b?.lines ?? []).length > 0 ? (
      <dl className="space-y-1 text-sm">
        {b!.lines!.map((l, i) => <Row key={`${l.label}-${i}`} label={l.label} value={rubles(l.amount_kopecks, l.amount_rub)} />)}
      </dl>
    ) : null;
  }
  const pack = b.rule === "pack";
  const appliedDays = b.rule === "days";
  const appliedGens = b.rule === "generations" || pack;
  return (
    <dl data-testid="refund-calc" data-rule={b.rule} className="space-y-1.5 text-sm">
      <Row id="refund-calc-paid" label={t("Оплачено")} value={kop(b.paid_kopecks)} strong />
      {(b.already_refunded_kopecks ?? 0) > 0 && <Row label={t("Уже возвращено")} value={kop(b.already_refunded_kopecks)} />}
      {hasDays && !pack && (
        <Row id="refund-calc-days" applied={appliedDays}
          label={<>{t("Истекло дней: {d} из {n}", { d: fmt(d ?? 0), n: fmt(D!) })}<span className="block text-xs">{t("удержание по дням")}</span></>}
          value={kop(b.by_days_kopecks)} />
      )}
      {hasGens && (
        <Row id="refund-calc-gens" applied={appliedGens}
          label={<>{Q != null ? t("Израсходовано генераций: {u} из {q}", { u: fmt(u ?? 0), q: fmt(Q) }) : t("Израсходовано генераций: {u}", { u: fmt(u ?? 0) })}
            <span className="block text-xs">{b.price_per_generation_kopecks
              ? t("удержание: {price} × {u}", { price: rub(kop(b.price_per_generation_kopecks)), u: fmt(u ?? 0) })
              : pack ? t("удержание: 29 ₽ × {u}", { u: fmt(u ?? 0) }) : t("удержание по генерациям")}</span></>}
          value={kop(b.by_generations_kopecks)} />
      )}
      <Row id="refund-calc-retained" strong value={kop(b.retained_kopecks)}
        label={appliedDays ? t("Удержано — больший размер, по дням") : appliedGens && !pack ? t("Удержано — больший размер, по генерациям") : t("Удержано")} />
      <p data-testid="refund-calc-tokens" className="pt-1 text-xs text-muted">{t("Расход токенов ИИ-инженера в расчёт возврата не входит (п. 2.3 Правил возврата).")}</p>
    </dl>
  );
}

function RefundForm() {
  const ids = useId();
  const payments = useGetRefundablePaymentsQuery();
  const refunds = useGetRefundsQuery();
  const [pid, setPid] = useState<string | null>(null);
  const quote = useGetRefundQuoteQuery(pid ?? "", { skip: !pid });
  const [send, sending] = useCreateRefundMutation();
  const [reason, setReason] = useState("");
  const [agree, setAgree] = useState(false);
  const [disagree, setDisagree] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const items = (payments.data?.items ?? []).filter((p) => p.refundable !== false);
  const q = quote.data && quote.data.payment_id === pid ? quote.data : null;
  const refund = q ? rubles(q.refund_kopecks, q.refund_rub) : 0;
  // Несогласие с расчётом не требует подтверждения суммы — заявление уходит на ручной разбор
  // К возврату 0 ₽ — подать можно только с несогласием (иначе сервер ответит not_refundable)
  const zero = Boolean(q && q.refund_kopecks <= 0);
  const ready = Boolean(q && (disagree || (agree && !zero)) && reason.trim().length >= REASON_MIN && !sending.isLoading);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!q || !ready) return;
    setMsg(null);
    try {
      await send(disagree
        ? { quote_id: q.quote_id, reason: reason.trim(), confirm: true, disagree: true }
        : { quote_id: q.quote_id, reason: reason.trim(), confirm: true }).unwrap();
      setMsg({ kind: "ok", text: disagree
        ? t("Заявление с несогласием отправлено на ручную проверку. Ответ придёт на почту, статус — ниже.")
        : t("Заявление отправлено. Решение придёт на почту, статус — ниже.") });
      setPid(null); setReason(""); setAgree(false); setDisagree(false);
    } catch (err) {
      const code = errorCode(err);
      if (code === "quote_expired") { setAgree(false); quote.refetch(); setMsg({ kind: "err", text: t("Расчёт устарел — сумма пересчитана. Проверьте её и подтвердите ещё раз.") }); }
      else if (code === "refund_open") setMsg({ kind: "err", text: t("По этому платежу уже есть заявление на возврат.") });
      else if (code === "not_refundable") setMsg({ kind: "err", text: t("По этому платежу возврат недоступен.") });
      else if (code === "reason_required") setMsg({ kind: "err", text: disagree ? t("Опишите, с чем вы не согласны в расчёте.") : t("Укажите причину возврата.") });
      else if (code === "confirm_required") setMsg({ kind: "err", text: t("Подтвердите сумму возврата галочкой.") });
      else setMsg({ kind: "err", text: t("Не удалось отправить заявление. Попробуйте ещё раз.") });
    }
  };

  const quoteErr = quote.isError ? errorCode(quote.error) : undefined;
  return (
    <form data-testid="refund-form" onSubmit={submit} noValidate>
      {payments.isLoading ? <p className="text-sm text-muted">{t("Загрузка…")}</p>
        : items.length === 0 ? <p data-testid="refund-none" className="text-sm text-muted">{t("Нет платежей, по которым можно оформить возврат.")}</p>
          : (
            <fieldset>
              <legend className="mb-2 text-sm text-muted">{t("Платёж")}</legend>
              <div className="space-y-1.5">
                {items.map((p) => (
                  <label key={p.id} className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-card px-3 py-2 text-sm ring-1 ring-line has-[:checked]:ring-accent/60">
                    <input type="radio" name={`${ids}-pay`} value={p.id} checked={pid === p.id} onChange={() => { setPid(p.id); setAgree(false); setMsg(null); }} className="mt-0.5 accent-[var(--color-accent-strong)]" />
                    <span className="min-w-0 flex-1 text-ink [overflow-wrap:anywhere]">{paymentLabel(p)}</span>
                    <span className="shrink-0 tabular-nums text-ink">{rub(rubles(p.amount_kopecks, p.amount_rub))}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

      {pid && quote.isFetching && !q && <p className="mt-3 text-sm text-muted">{t("Считаем сумму возврата…")}</p>}
      {pid && quote.isError && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {quoteErr === "pack_expired" ? t("Срок действия пакета истёк — возврат по нему не предусмотрен.") : quoteErr === "refund_open" ? t("По этому платежу уже есть заявление на возврат.") : quoteErr === "not_refundable" ? t("По этому платежу возврат недоступен.") : t("Не удалось посчитать сумму возврата.")}
        </p>
      )}
      {q && (
        <div data-testid="refund-quote" className="mt-3 rounded-xl bg-card p-3 ring-1 ring-line">
          <RefundCalc q={q} />
          {q.breakdown?.rule_text && <p className="mt-1 text-xs text-muted">{q.breakdown.rule_text}</p>}
          <p className="mt-2 flex items-baseline justify-between gap-3 border-t border-line pt-2">
            <span className="text-sm font-medium text-ink">{t("К возврату")}</span>
            <span data-testid="refund-amount" className="text-lg font-semibold tabular-nums text-ink">{rub(refund)}</span>
          </p>
          {q.valid_until && <p className="mt-1 text-xs text-muted">{t("Расчёт действует до {time}", { time: new Date(q.valid_until).toLocaleTimeString(getLocale(), { hour: "2-digit", minute: "2-digit" }) })}</p>}
        </div>
      )}
      {q && (
        <>
          <label htmlFor={`${ids}-reason`} className="mb-1 mt-3 block text-sm text-muted">{disagree ? t("Причина возврата и обоснование несогласия") : t("Причина возврата")}</label>
          <textarea id={`${ids}-reason`} data-testid="refund-reason" rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)}
            className="w-full resize-none rounded-2xl bg-card px-4 py-2.5 text-[15px] text-ink ring-1 ring-line placeholder:text-subtle focus:outline-none focus:ring-accent/60"
            placeholder={disagree ? t("Например: генерации списаны по ошибке, на самом деле я использовал меньше") : t("Например: тариф не подошёл для моих задач")} />
          <label className="mt-2 flex items-start gap-2.5 text-sm text-ink-2">
            <input type="checkbox" data-testid="refund-disagree" checked={disagree} onChange={(e) => { setDisagree(e.target.checked); if (e.target.checked) setAgree(false); }} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-accent-strong)]" />
            <span>{t("Не согласен с расчётом — прошу проверить вручную")}</span>
          </label>
          {zero && !disagree && (
            <p data-testid="refund-zero" className="mt-2 rounded-xl bg-warning-soft px-3 py-2 text-xs text-ink">{t("По расчёту к возврату 0 ₽. Если вы не согласны с расчётом, отметьте «Не согласен с расчётом» и опишите почему — заявление проверят вручную.")}</p>
          )}
          {!disagree && !zero && (
            <label className="mt-2 flex items-start gap-2.5 text-sm text-ink-2">
              <input type="checkbox" data-testid="refund-confirm" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-accent-strong)]" />
              <span>{t("Подтверждаю сумму возврата {sum}. Деньги вернутся на счёт, с которого была оплата, после проверки заявления.", { sum: rub(refund) })}</span>
            </label>
          )}
          <p data-testid="refund-dispute-note" className="ml-[26px] mt-1 text-xs text-muted">
            {t("Подтверждение суммы не лишает вас права оспорить расчёт (п. 5.1 и 5.6")}{" "}
            <Link to="/legal/refund" target="_blank" className="text-accent-text hover:underline">{t("Правил возврата")}</Link>{")."}
          </p>
          <button type="submit" data-testid="refund-submit" disabled={!ready} className={`${btn} mt-3 bg-accent-strong text-white enabled:hover:bg-accent-strong-hover disabled:cursor-not-allowed`}>
            <Undo2 className="h-4 w-4" strokeWidth={1.8} />{sending.isLoading ? t("Отправляем…") : t("Отправить заявление")}
          </button>
        </>
      )}
      {msg && <p role={msg.kind === "err" ? "alert" : "status"} className={`mt-3 text-sm ${msg.kind === "err" ? "text-danger" : "text-success"}`}>{msg.text}</p>}

      {(refunds.data?.items ?? []).length > 0 && (
        <div className="mt-4">
          <h4 className="text-sm font-medium text-ink">{t("Мои заявления")}</h4>
          <ul className="mt-1 divide-y divide-line">{refunds.data!.items.map((r) => <RefundStatus key={r.id} r={r} />)}</ul>
        </div>
      )}
    </form>
  );
}

export default function SubscriptionPanel({ plans, usage, currentId }: { plans: AccountPlans; usage?: AccountUsage; currentId: string }) {
  const paidEnd = usage?.period.basis === "paid_period" ? new Date(new Date(usage.period.end).getTime() - 1).toISOString() : null;
  const pack = plans.addons?.find((a) => a.id === PACK_ADDON && (a.for_plans ?? []).includes(currentId));
  const seat = currentId === "bureau" ? plans.addons?.find((a) => a.id === SEAT_ADDON) : undefined;
  const [refundOpen, setRefundOpen] = useState(false);
  return (
    <section data-testid="plan-subscription" aria-label={t("Подписка и оплата")} className="mt-8">
      <h2 className="text-lg font-semibold tracking-tight text-ink">{t("Подписка и оплата")}</h2>
      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className={card}>
          <AutorenewBlock endIso={paidEnd} />
          {(pack || seat) && (
            <div className="mt-4 grid gap-2 border-t border-line pt-4">
              {pack && <div data-testid="sub-buy-pack"><PayButton addon={PACK_ADDON} label={t("Пакет {n} генераций за {price}", { n: fmt(pack.generations), price: rub(rubles(pack.price_kopecks, pack.price_rub)) })} /></div>}
              {seat && <div data-testid="sub-buy-seat"><PayButton addon={SEAT_ADDON} /></div>}
            </div>
          )}
        </div>
        <div className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-[15px] font-medium text-ink"><ReceiptText className="h-4 w-4 text-accent" strokeWidth={1.8} />{t("Заявление на возврат")}</h3>
            {!refundOpen && <button type="button" data-testid="refund-open" onClick={() => setRefundOpen(true)} className="text-sm font-medium text-accent-text hover:underline">{t("Оформить")}</button>}
          </div>
          <p className="mt-1 text-xs text-muted">{t("Сумму считает сервер по правилам возврата: учитываются истёкшие дни периода и израсходованные генерации, удерживается больший размер.")}</p>
          {refundOpen && <div className="mt-3"><RefundForm /></div>}
        </div>
      </div>
    </section>
  );
}
