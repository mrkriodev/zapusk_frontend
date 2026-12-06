import { useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { buildPath } from "../../api";
import { useApi } from "../../useApi";
import { useMedia } from "../../useMedia";
import { useQueryState } from "../../useQueryState";
import { fmtDateTime, fmtNum } from "../../format";
import { METHOD, PAY_STATUS, PRODUCT, PROVIDER, productLine, kop, type Page, type PaymentsPage, type PayStatus, type Product, type Refund } from "../../billing";
import SearchInput from "../../components/SearchInput";
import { selectCls } from "../../components/selectCls";
import { Card, Empty, ErrorBox, PageHeader, Pagination, Spinner, Table, inputCls, td } from "../../components/ui";
import { BillingTabs, PayBadge } from "./common";
import { useBilling } from "./ctx";

const LIMIT = 25;
const KEYS = ["q", "status", "product", "since", "until", "offset"] as const;

export default function Payments() {
  const { status } = useBilling();
  const [qs, set] = useQueryState(KEYS);
  const offset = Number(qs.offset) || 0;
  const path = buildPath("/admin/billing/payments", { q: qs.q, status: qs.status, product: qs.product, since: qs.since, until: qs.until, limit: LIMIT, offset });
  const { data, error, loading, reload } = useApi<PaymentsPage>(path);
  const open = useApi<Page<Refund>>(buildPath("/admin/billing/refunds", { status: "open", limit: 1 }));
  const onSearch = useCallback((q: string) => set({ q }), [set]);
  const wide = useMedia("(min-width: 768px)");
  const navigate = useNavigate();
  const filtered = !!(qs.q || qs.status || qs.product || qs.since || qs.until);
  const t = data?.totals;

  return (
    <>
      <PageHeader
        title="Платежи"
        subtitle={`Оплата тарифов через ${status.methods.map((m) => METHOD[m] ?? m).join(", ") || "СБП"} · ${PROVIDER[status.provider] ?? status.provider}`}
      />
      <BillingTabs refundsOpen={open.data?.total} />
      {t && (
        <dl className="mb-4 grid grid-cols-3 gap-2 sm:gap-3" aria-label="Итоги">
          {(
            [
              [filtered ? "Оплачено по фильтру" : "Оплачено", kop(t.succeeded_kopecks), ""],
              ["Возвращено", kop(t.refunded_kopecks), t.refunded_kopecks ? "text-warning" : ""],
              ["Ожидают оплаты", fmtNum(t.count_pending), ""],
            ] as const
          ).map(([l, v, c]) => (
            <div key={l} className="min-w-0 rounded-2xl border border-line bg-card p-3 sm:p-4">
              <dt className="text-xs text-muted sm:text-[13px]">{l}</dt>
              <dd className={`tabular mt-1 break-words text-base font-semibold leading-tight tracking-tight sm:text-[26px] ${c || "text-ink"}`}>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      <Card bodyClassName="">
        <div className="flex flex-wrap gap-2 border-b border-line p-3 sm:p-4">
          <SearchInput value={qs.q} onChange={onSearch} placeholder="Почта, ID платежа или СБП" className="min-w-[220px] flex-1" />
          <select aria-label="Статус" className={`${selectCls} w-full sm:w-auto`} value={qs.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">Все статусы</option>
            {(Object.keys(PAY_STATUS) as PayStatus[]).map((s) => (
              <option key={s} value={s}>
                {PAY_STATUS[s][0]}
              </option>
            ))}
          </select>
          <select aria-label="Покупка" className={`${selectCls} w-full sm:w-auto`} value={qs.product} onChange={(e) => set({ product: e.target.value })}>
            <option value="">Все покупки</option>
            {(Object.keys(PRODUCT) as Product[]).map((p) => (
              <option key={p} value={p}>
                {PRODUCT[p]}
              </option>
            ))}
          </select>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <input type="date" aria-label="С даты" className={`${inputCls} min-w-0 flex-1 sm:w-40`} value={qs.since} onChange={(e) => set({ since: e.target.value })} />
            <span className="text-muted">—</span>
            <input type="date" aria-label="По дату" className={`${inputCls} min-w-0 flex-1 sm:w-40`} value={qs.until} onChange={(e) => set({ until: e.target.value })} />
          </div>
        </div>
        {error && (
          <div className="p-4">
            <ErrorBox error={error} onRetry={reload} />
          </div>
        )}
        {loading && !data && <Spinner />}
        {data && data.items.length === 0 && <Empty>{filtered ? "По фильтрам платежей нет. Сбросьте фильтры или измените период." : "Платежей пока нет."}</Empty>}
        {data && data.items.length > 0 && wide && (
          <Table head={["Дата", "Пользователь", "Покупка", "Сумма", "Статус", "Способ"]} minWidth={860}>
            {data.items.map((p) => (
              <tr key={p.id} className="cursor-pointer hover:bg-panel" onClick={() => navigate(`/billing/payments/${encodeURIComponent(p.id)}`)}>
                <td className={`${td} whitespace-nowrap text-ink-2`}>{fmtDateTime(p.paid_at ?? p.created_at)}</td>
                <td className={td}>
                  <Link to={`/billing/payments/${encodeURIComponent(p.id)}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                    {p.user_email ?? p.user_id}
                  </Link>
                  <div className="font-mono text-xs text-subtle">{p.id}</div>
                </td>
                <td className={td}>{productLine(p)}</td>
                <td className={`${td} tabular whitespace-nowrap`}>
                  {kop(p.amount_kopecks)}
                  {p.refunded_kopecks > 0 && <div className="text-xs text-warning">возврат {kop(p.refunded_kopecks)}</div>}
                </td>
                <td className={td}>
                  <div className="flex flex-wrap items-center gap-1">
                    <PayBadge status={p.status} />
                    {p.refund_open && <span className="text-xs text-warning">возврат открыт</span>}
                  </div>
                </td>
                <td className={`${td} text-ink-2`}>{p.method ? (METHOD[p.method] ?? p.method) : "—"}</td>
              </tr>
            ))}
          </Table>
        )}
        {data && data.items.length > 0 && !wide && (
          <ul className="divide-y divide-line" aria-label="Платежи">
            {data.items.map((p) => (
              <li key={p.id}>
                <Link to={`/billing/payments/${encodeURIComponent(p.id)}`} className="block min-w-0 p-3 hover:bg-panel">
                  <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0 truncate font-medium text-ink">{p.user_email ?? p.user_id}</span>
                    <span className="tabular shrink-0 font-medium text-ink">{kop(p.amount_kopecks)}</span>
                  </div>
                  <div className="mt-0.5 text-sm text-ink-2">{productLine(p)}</div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <PayBadge status={p.status} />
                    {p.refund_open && <span className="text-warning">возврат открыт</span>}
                    <span>{fmtDateTime(p.paid_at ?? p.created_at)}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {data && <Pagination total={data.total} limit={LIMIT} offset={offset} onChange={(o) => set({ offset: String(o) })} />}
      </Card>
    </>
  );
}
