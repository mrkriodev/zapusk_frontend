import type { ReactNode } from "react";
import { BillingCtx, useBilling } from "./ctx";
import { NavLink } from "react-router-dom";
import { PowerOff } from "lucide-react";
import { useApi } from "../../useApi";
import { useSession } from "../../session";
import { PAY_STATUS, REFUND_STATUS, billingCan, type BillingStatus, type PayStatus, type RefundStatus } from "../../billing";
import { Badge, Card, ErrorBox, PageHeader, Spinner } from "../../components/ui";


/** Раздел работает за флагом billing_enabled: пока он выключен — только пояснение. */
export function BillingGate({ children }: { children: ReactNode }) {
  const { me } = useSession();
  const { data, error, loading, reload } = useApi<BillingStatus>("/admin/billing/status");
  if (loading && !data) return <Spinner />;
  const disabled = (error && (error.code === "billing_disabled" || error.status === 404)) || data?.enabled === false;
  if (disabled) return <BillingOff />;
  if (error || !data) return <ErrorBox error={error ?? "Нет ответа"} onRetry={reload} />;
  const can = billingCan(me?.roles, data);
  return <BillingCtx.Provider value={{ status: data, can, me: me ? { email: me.email } : null }}>{children}</BillingCtx.Provider>;
}

function BillingOff() {
  return (
    <>
      <PageHeader title="Платежи" subtitle="Оплата тарифов через СБП" />
      <Card>
        <div className="flex items-start gap-3" data-testid="billing-off">
          <PowerOff className="mt-0.5 h-5 w-5 shrink-0 text-muted" aria-hidden />
          <div className="min-w-0 text-sm">
            <p className="font-medium text-ink">Оплата выключена</p>
            <p className="mt-1 text-ink-2">
              Флаг <code className="rounded bg-panel-2 px-1">billing_enabled</code> выключен на сервере. Пользователи не видят оплату, платежей и возвратов нет. Раздел
              заработает сам, когда флаг включат.
            </p>
          </div>
        </div>
      </Card>
    </>
  );
}

export function BillingTabs({ refundsOpen }: { refundsOpen?: number }) {
  const { can } = useBilling();
  const tabs: [string, ReactNode, boolean?][] = [
    ["/billing", "Платежи", true],
    ["/billing/refunds", <>Возвраты{refundsOpen ? <span className="tabular ml-1.5 rounded-full bg-warning-soft px-1.5 text-xs text-warning">{refundsOpen}</span> : null}</>],
  ];
  tabs.push(["/billing/subscriptions", "Подписки"]);
  if (can.grant) tabs.push(["/billing/grants", "Ручное начисление"]);
  return (
    <nav aria-label="Платежи" className="thin-scroll -mx-1 mb-4 flex gap-1 overflow-x-auto px-1 py-1">
      {tabs.map(([to, label, end]) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            `inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors ${
              isActive ? "bg-ink text-surface" : "bg-card text-ink-2 ring-1 ring-line-strong hover:bg-panel-2"
            }`
          }
        >
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

export function PayBadge({ status }: { status: PayStatus }) {
  const [label, tone, hint] = PAY_STATUS[status] ?? [status, "neutral" as const, ""];
  return <Badge tone={tone} title={hint}>{label}</Badge>;
}

export function RefundBadge({ status }: { status: RefundStatus }) {
  const [label, tone, hint] = REFUND_STATUS[status] ?? [status, "neutral" as const, ""];
  return <Badge tone={tone} title={hint}>{label}</Badge>;
}
