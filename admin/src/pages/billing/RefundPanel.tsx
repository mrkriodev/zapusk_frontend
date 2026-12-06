import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api";
import { fmtDateTime } from "../../format";
import { OPEN_REFUND, SOURCE, billingErrorText, idemKey, kop, parseRub, type Payment, type Refund, type RefundSource } from "../../billing";
import ReasonModal from "../../components/ReasonModal";
import { selectCls } from "../../components/selectCls";
import { Badge, Button, ErrorBox, Field, inputCls } from "../../components/ui";
import { RefundBadge } from "./common";
import { useBilling } from "./ctx";

const base = (id: string) => `/admin/billing/refunds/${encodeURIComponent(id)}`;

/** Заявление на возврат: источник, текст заявления пользователя, причина в журнал. */
export function RefundRequestDialog({ payment, onClose, onDone }: { payment: Payment; onClose: () => void; onDone: () => void }) {
  const [source, setSource] = useState<RefundSource>("user_request");
  const [statement, setStatement] = useState("");
  const left = payment.amount_kopecks - payment.refunded_kopecks;
  return (
    <ReasonModal
      title="Оформить возврат"
      description={`Платёж ${payment.id} · ${payment.user_email ?? payment.user_id} · оплачено ${kop(payment.amount_kopecks)}, можно вернуть до ${kop(left)}. Сумму рассчитает и подтвердит финансист.`}
      confirmLabel="Создать заявление"
      minLength={10}
      hint="Не короче 10 символов. Сохраняется в журнале действий (billing.refund_request)."
      extra={
        <div className="mb-3 space-y-3">
          <Field label="Основание">
            <select aria-label="Основание" className={`${selectCls} w-full`} value={source} onChange={(e) => setSource(e.target.value as RefundSource)}>
              {(Object.keys(SOURCE) as RefundSource[]).map((s) => (
                <option key={s} value={s}>
                  {SOURCE[s]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Текст заявления" hint="Скопируйте из письма или обращения — увидит финансист">
            <textarea aria-label="Текст заявления" rows={3} maxLength={2000} value={statement} onChange={(e) => setStatement(e.target.value)} className={`${inputCls} h-auto py-2`} />
          </Field>
        </div>
      }
      onSubmit={async (reason) => {
        try {
          await api(`/admin/billing/payments/${encodeURIComponent(payment.id)}/refunds`, { method: "POST", body: { source, statement: statement.trim() || null, reason } });
        } catch (e) {
          throw new Error(billingErrorText(e), { cause: e });
        }
        onDone();
      }}
      onClose={onClose}
    />
  );
}

/** Подтверждение возврата: сумма (по умолчанию — расчёт), отзыв тарифа, причина и явная галочка. */
function ApproveDialog({ refund, payment, onClose, onDone }: { refund: Refund; payment?: Pick<Payment, "amount_kopecks" | "refunded_kopecks" | "product"> | null; onClose: () => void; onDone: () => void }) {
  const calc = refund.calc ?? refund.quote ?? null;
  // без платежа (очередь возвратов) — остаток из расчёта; окончательно проверяет сервер (422 amount_exceeds)
  const max = payment ? payment.amount_kopecks - payment.refunded_kopecks : calc ? (calc.paid_kopecks !== undefined ? calc.paid_kopecks - (calc.already_refunded_kopecks ?? 0) : calc.refund_kopecks + (calc.retained_kopecks ?? 0)) : 0;
  const [amount, setAmount] = useState(calc ? String(calc.refund_kopecks / 100).replace(".", ",") : "");
  const n = parseRub(amount);
  const full = n !== null && n === max;
  // при полном возврате тариф по умолчанию отключаем (контракт, раздел 5)
  const [revoke, setRevoke] = useState<boolean | null>(null);
  const revokePlan = revoke ?? full;
  const [checked, setChecked] = useState(false);
  const [key] = useState(idemKey);
  const bad = n === null || n <= 0 || n > max;
  return (
    <ReasonModal
      title="Подтвердить возврат"
      danger
      confirmLabel={bad ? "Подтвердить возврат" : `Вернуть ${kop(n)} через СБП`}
      minLength={10}
      hint="Не короче 10 символов. Деньги уйдут пользователю — отменить нельзя. Пишется в журнал (billing.refund_approve)."
      extra={
        <div className="mb-3 space-y-3">
          <Field label="Сумма возврата, ₽" hint={`Расчёт: ${kop(calc?.refund_kopecks)} · максимум ${kop(max)}`}>
            <input aria-label="Сумма возврата" inputMode="decimal" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={bad} />
          </Field>
          {bad && amount !== "" && <p className="-mt-2 text-xs text-danger">Сумма — больше 0 и не больше {kop(max)}</p>}
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" className="mt-0.5" checked={revokePlan} onChange={(e) => setRevoke(e.target.checked)} />
            <span>Отключить оплаченный тариф или пакет после возврата</span>
          </label>
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
            <span>Я проверил расчёт и сумму</span>
          </label>
        </div>
      }
      onSubmit={async (reason) => {
        if (bad) throw new Error(`Укажите сумму больше 0 и не больше ${kop(max)}`);
        if (!checked) throw new Error("Отметьте «Я проверил расчёт и сумму»");
        try {
          await api(`${base(refund.id)}/approve`, { method: "POST", body: { amount_kopecks: n, amount_rub: n / 100, revoke_plan: revokePlan, reason }, headers: { "Idempotency-Key": key } });
        } catch (e) {
          throw new Error(billingErrorText(e), { cause: e });
        }
        onDone();
      }}
      onClose={onClose}
    />
  );
}

function Calc({ refund }: { refund: Refund }) {
  const c = refund.calc ?? refund.quote;
  if (!c) return null;
  return (
    <div className="mt-3 rounded-xl bg-panel p-3 text-sm" data-testid="refund-calc">
      <div className="mb-1 font-medium text-ink">{refund.calc ? "Расчёт" : refund.dispute ? "Расчёт на сайте — пользователь не согласен" : "Расчёт на сайте"}</div>
      <p className="text-xs text-muted">{c.rule_text ?? c.rule}</p>
      <ul className="mt-2 space-y-1">
        {c.lines.map((l, i) => (
          <li key={i} className="flex justify-between gap-3">
            <span className="min-w-0 text-ink-2">{l.label}</span>
            <span className="tabular shrink-0 text-ink">{kop(l.amount_kopecks)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex justify-between gap-3 border-t border-line pt-2 font-medium">
        <span>К возврату</span>
        <span className="tabular">{kop(c.refund_kopecks)}</span>
      </div>
    </div>
  );
}

/** Один возврат: статус, заявление, расчёт и действия по правам (четыре глаза — на сервере и в подсказке). */
export function RefundItem({ refund, payment, showPayment, onChanged }: { refund: Refund; payment?: Pick<Payment, "amount_kopecks" | "refunded_kopecks" | "product"> | null; showPayment?: boolean; onChanged: () => void }) {
  const { can, me } = useBilling();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"approve" | "reject" | null>(null);
  const sameActor = !!me && !!refund.requested_by && refund.requested_by === me.email;
  const canCalc = can.refund_approve && (refund.status === "requested" || refund.status === "calculated");
  const canDecide = can.refund_approve && refund.status === "calculated";

  const calculate = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`${base(refund.id)}/calculate`, { method: "POST" });
      onChanged();
    } catch (e) {
      setError(billingErrorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className={`rounded-2xl border p-3 sm:p-4 ${refund.dispute && OPEN_REFUND.includes(refund.status) ? "border-warning bg-warning-soft/40" : "border-line"}`} aria-label={`Возврат ${refund.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <RefundBadge status={refund.status} />
        {refund.dispute && (
          <Badge tone="warning" title="Пользователь не согласен с расчётом на сайте — нужен ручной разбор">
            Спор с расчётом
          </Badge>
        )}
        <span className="text-sm font-medium text-ink">{SOURCE[refund.source] ?? refund.source}</span>
        {refund.amount_kopecks !== null && <span className="tabular text-sm text-ink">· {kop(refund.amount_kopecks)}</span>}
        <span className="ml-auto text-xs text-muted">{fmtDateTime(refund.requested_at)}</span>
      </div>
      <div className="mt-1 break-words text-xs text-muted">
        {showPayment && (
          <>
            <Link className="text-accent-text hover:underline" to={`/billing/payments/${encodeURIComponent(refund.payment_id)}`}>
              {refund.user_email ?? refund.payment_id}
            </Link>{" "}
            ·{" "}
          </>
        )}
        Заявление: {refund.requested_by ?? "—"}
        {refund.approved_by && ` · подтвердил ${refund.approved_by} ${fmtDateTime(refund.approved_at)}`}
        {refund.provider_refund_id && ` · СБП ${refund.provider_refund_id}`}
      </div>
      {refund.statement && <blockquote className="mt-2 whitespace-pre-wrap break-words border-l-2 border-line-strong pl-3 text-sm text-ink-2">{refund.statement}</blockquote>}
      {refund.reason && <p className="mt-1 break-words text-xs text-muted">Причина: {refund.reason}</p>}
      {refund.rejected_reason && <p className="mt-1 break-words text-sm text-ink-2">Отказ: {refund.rejected_reason}</p>}
      {refund.error && <p className="mt-1 break-words text-sm text-danger">Банк: {refund.error}</p>}
      <Calc refund={refund} />
      {(canCalc || canDecide) && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {canCalc && (
            <Button size="sm" onClick={calculate} disabled={busy}>
              {busy ? "Считаем…" : refund.calc ? "Пересчитать" : "Рассчитать сумму"}
            </Button>
          )}
          {canDecide && (
            <Button size="sm" variant="primary" disabled={sameActor} onClick={() => setDialog("approve")} title={sameActor ? "Заявление создали вы — подтвердить должен другой сотрудник" : undefined}>
              Подтвердить возврат
            </Button>
          )}
          {canDecide && (
            <Button size="sm" variant="ghost" onClick={() => setDialog("reject")}>
              Отклонить
            </Button>
          )}
          {canDecide && sameActor && <span className="text-xs text-muted">Заявление создали вы — подтвердить должен другой сотрудник</span>}
        </div>
      )}
      {!can.refund_approve && (refund.status === "requested" || refund.status === "calculated") && <p className="mt-2 text-xs text-muted">Рассчитает и подтвердит финансовый контролёр.</p>}
      {error && (
        <div className="mt-3">
          <ErrorBox error={error} />
        </div>
      )}
      {dialog === "approve" && <ApproveDialog refund={refund} payment={payment} onClose={() => setDialog(null)} onDone={onChanged} />}
      {dialog === "reject" && (
        <ReasonModal
          title="Отклонить возврат"
          description="Пользователю нужно будет сообщить причину отказа."
          confirmLabel="Отклонить"
          danger
          minLength={10}
          hint="Не короче 10 символов. Пишется в журнал (billing.refund_reject)."
          onSubmit={async (reason) => {
            try {
              await api(`${base(refund.id)}/reject`, { method: "POST", body: { reason } });
            } catch (e) {
              throw new Error(billingErrorText(e), { cause: e });
            }
            onChanged();
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </article>
  );
}
