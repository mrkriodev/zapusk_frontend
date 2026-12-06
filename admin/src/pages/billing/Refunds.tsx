import { useCallback } from "react";
import { buildPath } from "../../api";
import { useApi } from "../../useApi";
import { useQueryState } from "../../useQueryState";
import { REFUND_STATUS, type Page, type Refund, type RefundStatus } from "../../billing";
import SearchInput from "../../components/SearchInput";
import { selectCls } from "../../components/selectCls";
import { Card, Empty, ErrorBox, PageHeader, Pagination, Spinner } from "../../components/ui";
import { BillingTabs } from "./common";
import { useBilling } from "./ctx";
import { RefundItem } from "./RefundPanel";

const LIMIT = 20;

/** Очередь возвратов: по умолчанию — открытые (заявление → расчёт → подтверждение). */
export default function Refunds() {
  const { can } = useBilling();
  const [qs, set] = useQueryState(["q", "status", "offset"] as const);
  const offset = Number(qs.offset) || 0;
  const status = qs.status || "open";
  const { data, error, loading, reload } = useApi<Page<Refund>>(buildPath("/admin/billing/refunds", { q: qs.q, status: status === "all" ? "" : status, limit: LIMIT, offset }));
  const open = useApi<Page<Refund>>(buildPath("/admin/billing/refunds", { status: "open", limit: 1 }), [data]);
  const onSearch = useCallback((q: string) => set({ q }), [set]);
  const changed = () => {
    reload();
    open.reload();
  };

  return (
    <>
      <PageHeader
        title="Платежи"
        subtitle={can.refund_approve ? "Возвраты: рассчитайте сумму и подтвердите. Подтверждает не тот, кто создал заявление." : "Возвраты: заявления создаёт поддержка, рассчитывает и подтверждает финансовый контролёр."}
      />
      <BillingTabs refundsOpen={open.data?.total} />
      <Card bodyClassName="">
        <div className="flex flex-wrap gap-2 border-b border-line p-3 sm:p-4">
          <SearchInput value={qs.q} onChange={onSearch} placeholder="Почта или ID платежа" className="min-w-[220px] flex-1" />
          <select aria-label="Статус возврата" className={`${selectCls} w-full sm:w-auto`} value={status} onChange={(e) => set({ status: e.target.value === "open" ? "" : e.target.value })}>
            <option value="open">Открытые</option>
            <option value="all">Все</option>
            {(Object.keys(REFUND_STATUS) as RefundStatus[]).map((s) => (
              <option key={s} value={s}>
                {REFUND_STATUS[s][0]}
              </option>
            ))}
          </select>
        </div>
        {error && (
          <div className="p-4">
            <ErrorBox error={error} onRetry={reload} />
          </div>
        )}
        {loading && !data && <Spinner />}
        {data && data.items.length === 0 && <Empty>{status === "open" ? "Открытых возвратов нет." : "Возвратов по фильтру нет."}</Empty>}
        {data && data.items.length > 0 && (
          <div className="space-y-3 p-3 sm:p-4">
            {data.items.map((r) => (
              <RefundItem key={r.id} refund={r} showPayment onChanged={changed} />
            ))}
          </div>
        )}
        {data && <Pagination total={data.total} limit={LIMIT} offset={offset} onChange={(o) => set({ offset: String(o) })} />}
      </Card>
    </>
  );
}
