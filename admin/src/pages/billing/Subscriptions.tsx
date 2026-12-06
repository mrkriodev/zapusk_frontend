import { useCallback, useState } from "react";
import { api, buildPath } from "../../api";
import { useApi } from "../../useApi";
import { useMedia } from "../../useMedia";
import { useQueryState } from "../../useQueryState";
import { fmtDateTime } from "../../format";
import { billingErrorText, type Page, type Subscription } from "../../billing";
import ReasonModal from "../../components/ReasonModal";
import SearchInput from "../../components/SearchInput";
import { selectCls } from "../../components/selectCls";
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Spinner, Table, td } from "../../components/ui";
import { BillingTabs } from "./common";
import { useBilling } from "./ctx";

const SUB_STATUS: Record<string, [string, "success" | "neutral" | "warning" | "danger"]> = {
  pending: ["Ждёт первой оплаты", "neutral"],
  active: ["Автопродление", "success"],
  past_due: ["Не списалось", "danger"],
  canceled: ["Автопродление выключено", "neutral"],
};
const VIA: Record<string, string> = { user: "пользователь в кабинете", token: "ссылка из письма", admin: "администратор", bank: "банк" };

function SubBadge({ status }: { status: string }) {
  const [l, t] = SUB_STATUS[status] ?? [status, "neutral" as const];
  return <Badge tone={t}>{l}</Badge>;
}

/** Подписки СБП с автопродлением: просмотр и отключение по обращению пользователя. */
export default function Subscriptions() {
  const { can } = useBilling();
  const [qs, set] = useQueryState(["q", "status"] as const);
  const { data, error, loading, reload } = useApi<Page<Subscription>>(buildPath("/admin/billing/subscriptions", { q: qs.q, status: qs.status }));
  const onSearch = useCallback((q: string) => set({ q }), [set]);
  const [cancel, setCancel] = useState<Subscription | null>(null);
  const wide = useMedia("(min-width: 768px)");
  const action = (s: Subscription) =>
    can.subscription_cancel && (s.status === "active" || s.status === "past_due") ? (
      <Button size="sm" onClick={() => setCancel(s)}>
        Отключить
      </Button>
    ) : null;

  return (
    <>
      <PageHeader title="Платежи" subtitle="Подписки с автопродлением через СБП. Отключение не возвращает деньги за текущий период." />
      <BillingTabs />
      <Card bodyClassName="">
        <div className="flex flex-wrap gap-2 border-b border-line p-3 sm:p-4">
          <SearchInput value={qs.q} onChange={onSearch} placeholder="Почта пользователя" className="min-w-[220px] flex-1" />
          <select aria-label="Статус подписки" className={`${selectCls} w-full sm:w-auto`} value={qs.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">Все</option>
            {Object.entries(SUB_STATUS).map(([k, [l]]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        {error && (
          <div className="p-4">
            <ErrorBox error={billingErrorText(error)} onRetry={reload} />
          </div>
        )}
        {loading && !data && <Spinner />}
        {data && data.items.length === 0 && <Empty>Подписок нет.</Empty>}
        {data && data.items.length > 0 && wide && (
          <Table head={["Пользователь", "Тариф", "Статус", "Следующее списание", "Согласие", ""]} minWidth={820}>
            {data.items.map((s) => (
              <tr key={s.id}>
                <td className={td}>{s.user_email ?? "—"}</td>
                <td className={td}>{s.plan.toUpperCase()}</td>
                <td className={td}>
                  <SubBadge status={s.status} />
                  {s.canceled_at && <div className="mt-1 text-xs text-muted">{fmtDateTime(s.canceled_at)} · {VIA[s.canceled_via ?? ""] ?? s.canceled_via}</div>}
                  {s.status === "canceled" && s.period_end && <div className="text-xs text-muted">тариф до {fmtDateTime(s.period_end)}</div>}
                </td>
                <td className={`${td} whitespace-nowrap`}>{fmtDateTime(s.next_charge_at)}</td>
                <td className={`${td} text-xs text-ink-2`}>{s.consent_version ? `v${s.consent_version} · ${fmtDateTime(s.consent_at)}` : "—"}</td>
                <td className={`${td} text-right`}>{action(s)}</td>
              </tr>
            ))}
          </Table>
        )}
        {data && data.items.length > 0 && !wide && (
          <ul className="divide-y divide-line">
            {data.items.map((s) => (
              <li key={s.id} className="min-w-0 p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 truncate font-medium">{s.user_email ?? "—"}</span>
                  <SubBadge status={s.status} />
                </div>
                <div className="mt-1 text-xs text-muted">
                  {s.plan.toUpperCase()} · следующее списание {fmtDateTime(s.next_charge_at)}
                </div>
                {action(s) && <div className="mt-2">{action(s)}</div>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {cancel && (
        <ReasonModal
          title="Отключить автопродление"
          description={`${cancel.user_email}: тариф ${cancel.plan.toUpperCase()} останется до конца оплаченного периода, следующего списания (${fmtDateTime(cancel.next_charge_at)}) не будет.`}
          confirmLabel="Отключить"
          danger
          minLength={10}
          hint="Не короче 10 символов. Пишется в журнал (billing.subscription_cancel)."
          onSubmit={async (reason) => {
            try {
              await api(`/admin/billing/subscriptions/${encodeURIComponent(cancel.id)}/cancel`, { method: "POST", body: { reason } });
            } catch (e) {
              throw new Error(billingErrorText(e), { cause: e });
            }
            reload();
          }}
          onClose={() => setCancel(null)}
        />
      )}
    </>
  );
}
