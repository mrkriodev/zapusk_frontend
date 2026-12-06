import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useApi } from "../../useApi";
import { fmtDate, fmtDateTime } from "../../format";
import { EVENT, EVENT_ALERT, METHOD, PROVIDER, OPEN_REFUND, PAY_STATUS, PRODUCT, RECEIPT_STATUS, billingErrorText, productLine, kop, type Consent, type PaymentDetail } from "../../billing";
import BackLink from "../../components/BackLink";
import { Button, Card, Empty, ErrorBox, KV, PageHeader, Spinner } from "../../components/ui";
import { PayBadge } from "./common";
import { useBilling } from "./ctx";
import { RefundItem, RefundRequestDialog } from "./RefundPanel";

const consent = (c: Consent | null | undefined) => (c ? `v${c.version} · ${fmtDateTime(c.accepted_at)}${c.ip ? ` · ${c.ip}` : ""}` : "—");

export default function PaymentCard() {
  const { id = "" } = useParams();
  const { can } = useBilling();
  const { data: p, error, loading, reload } = useApi<PaymentDetail>(`/admin/billing/payments/${encodeURIComponent(id)}`);
  const [asking, setAsking] = useState(false);

  if (loading && !p) return <Spinner />;
  if (error || !p) return <ErrorBox error={error ? billingErrorText(error) : "Платёж не найден"} onRetry={reload} />;

  const left = p.amount_kopecks - p.refunded_kopecks;
  const hasOpen = p.refunds.some((r) => OPEN_REFUND.includes(r.status));
  const refundable = (p.status === "succeeded" || p.status === "partially_refunded") && left > 0 && p.product !== "grant";
  const why = !refundable ? (p.product === "grant" ? "Ручное начисление без оплаты — возвращать нечего" : `Возврат доступен только для оплаченных платежей (сейчас: ${PAY_STATUS[p.status]?.[0] ?? p.status})`) : hasOpen ? "По платежу уже есть открытый возврат" : null;

  return (
    <>
      <BackLink to="/billing" label="Платежи" />
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {kop(p.amount_kopecks)} <PayBadge status={p.status} />
          </span>
        }
        subtitle={`${productLine(p)} · ${p.user_email ?? p.user_id}`}
        actions={
          can.refund_request && (
            <Button variant="primary" disabled={!!why} title={why ?? undefined} onClick={() => setAsking(true)}>
              Оформить возврат
            </Button>
          )
        }
      />
      {can.refund_request && why && <p className="-mt-2 mb-4 text-sm text-muted">{why}</p>}
      {[...new Set(p.events.map((e) => e.kind))].map((k) => {
        const a = EVENT_ALERT[k];
        return a ? (
          <p key={k} role="alert" className={`mb-4 rounded-xl px-3 py-2 text-sm ${a[1] === "danger" ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning"}`}>
            {a[0]}
          </p>
        ) : null;
      })}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0 space-y-4">
          <Card title="Платёж">
            <KV
              items={[
                ["Пользователь", <Link key="u" className="text-accent-text hover:underline" to={`/users/${encodeURIComponent(p.user_id)}`}>{p.user_email ?? p.user_id}</Link>],
                ["Покупка", `${PRODUCT[p.product] ?? p.product}: ${productLine(p)}`],
                ["Сумма", kop(p.amount_kopecks)],
                ["Возвращено", p.refunded_kopecks ? kop(p.refunded_kopecks) : "—"],
                ["Способ", `${p.method ? (METHOD[p.method] ?? p.method) : "—"} · ${PROVIDER[p.provider] ?? p.provider}`],
                ["ID в СБП", <span key="pp" className="font-mono text-xs">{p.provider_payment_id ?? "—"}</span>],
                ["Создан", fmtDateTime(p.created_at)],
                ["Оплачен", fmtDateTime(p.paid_at)],
                ["Тариф выдан", p.plan_applied ? `Да${p.expires_at ? `, до ${fmtDate(p.expires_at)}` : ""}` : "Нет"],
                ["Плательщик", p.payer_type === "legal" ? `Юрлицо${p.payer_inn ? ` · ИНН ${p.payer_inn}` : ""}` : p.payer_type === "individual" ? "Физлицо" : "—"],
                ["Оферта", consent(p.offer)],
                ["Автопродление", p.autorenew_consent ? <>Согласие {consent(p.autorenew_consent)}{p.subscription_id && <div className="font-mono text-xs text-muted">подписка {p.subscription_id}</div>}</> : "Нет"],
                ["Чек", p.receipt_status ? (RECEIPT_STATUS[p.receipt_status] ?? p.receipt_status) : "—"],
                ["ID платежа", <span key="id" className="font-mono text-xs">{p.id}</span>],
              ]}
            />
            {p.failure_reason && <p className="mt-3 break-words text-sm text-danger">Причина отказа: {p.failure_reason}</p>}
          </Card>
          {!!p.receipts?.length && (
            <Card title={`Чеки · ${p.receipts.length}`} bodyClassName="">
              <ul className="divide-y divide-line">
                {p.receipts.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                    <span className="font-medium text-ink">{r.type === "income_return" ? "Чек возврата прихода" : "Чек прихода"}</span>
                    <span className="tabular">{kop(r.amount_kopecks)}</span>
                    <span className={r.status === "failed" ? "text-danger" : "text-ink-2"}>{RECEIPT_STATUS[r.status] ?? r.status}</span>
                    {r.provider === "stub" && <span className="text-xs text-muted">заглушка ОФД</span>}
                    <span className="ml-auto text-xs text-muted">{fmtDateTime(r.created_at)}</span>
                    {(r.fiscal_id || r.error) && <span className="w-full break-words text-xs text-muted">{r.fiscal_id ? `ФП ${r.fiscal_id}` : ""}{r.error ? ` ${r.error}` : ""}</span>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card title={`Возвраты${p.refunds.length ? ` · ${p.refunds.length}` : ""}`}>
            {p.refunds.length === 0 ? (
              <p className="text-sm text-muted">Возвратов по платежу не было.</p>
            ) : (
              <div className="space-y-3">
                {p.refunds.map((r) => (
                  <RefundItem key={r.id} refund={r} payment={p} onChanged={reload} />
                ))}
              </div>
            )}
          </Card>
        </div>
        <Card title="История" className="min-w-0">
          {p.events.length === 0 ? (
            <Empty>Событий нет</Empty>
          ) : (
            <ol className="space-y-3">
              {p.events.map((e, i) => (
                <li key={i} className={`border-l-2 pl-3 text-sm ${EVENT_ALERT[e.kind] ? (EVENT_ALERT[e.kind]![1] === "danger" ? "border-danger" : "border-warning") : "border-line-strong"}`}>
                  <div className="flex flex-wrap items-center gap-x-2">
                    <span className="font-medium text-ink">{EVENT[e.kind] ?? e.kind}</span>
                    {e.status && <span className="text-ink-2">{PAY_STATUS[e.status as keyof typeof PAY_STATUS]?.[0] ?? e.status}</span>}
                  </div>
                  <div className="text-xs text-muted">
                    {fmtDateTime(e.at)}
                    {e.actor_email && ` · ${e.actor_email}`}
                  </div>
                  {e.note && <p className="mt-0.5 break-words text-xs text-ink-2">{e.note}</p>}
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
      {asking && <RefundRequestDialog payment={p} onClose={() => setAsking(false)} onDone={reload} />}
    </>
  );
}
