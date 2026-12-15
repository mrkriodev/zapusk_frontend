import { CheckCircle2, TriangleAlert } from "lucide-react";
import { useApi } from "../../useApi";
import { fmtDateTime } from "../../format";
import { creditErrorText, credits, signed, type CreditReconcile } from "../../credits";
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Spinner, Table, td } from "../../components/ui";
import { CreditsTabs, LedgerOff, ModeBadge } from "./common";

const hoursAgo = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 36e5));

/** Сверка (5.2): по каждому счёту сумма журнала live = Σ remaining партий; резервы, висящие дольше TTL */
export default function Reconcile() {
  const { data, error, loading, reload } = useApi<CreditReconcile>("/admin/credits/reconcile");
  const bad = data?.accounts.filter((a) => !a.ok) ?? [];
  return (
    <>
      <PageHeader
        title="Кредиты"
        subtitle="Сверка журнала с партиями и висящие резервы."
        actions={
          <Button onClick={reload} disabled={loading}>
            Проверить снова
          </Button>
        }
      />
      <CreditsTabs />
      {error && <ErrorBox error={creditErrorText(error)} onRetry={reload} />}
      {loading && !data && <Spinner />}
      {data && !data.ledger_enabled && <LedgerOff />}
      {data?.ledger_enabled && (
        <div className="space-y-4">
          <Card>
            <div className="flex flex-wrap items-start gap-3" data-testid="credits-reconcile-status" data-ok={data.ok}>
              {data.ok ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden /> : <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden />}
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium text-ink">{data.ok ? "Расхождений нет" : "Есть расхождения"}</p>
                <p className="mt-1 text-ink-2">
                  Счетов проверено: {data.accounts.length}; с расхождением: {bad.length}; висящих резервов: {data.stale_holds.length}.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone="success">учёт включён</Badge>
                {data.enforced ? <Badge tone="accent">списание включено</Badge> : <Badge>без списания (ENFORCE выкл.)</Badge>}
              </div>
            </div>
          </Card>
          <Card title="Счета" bodyClassName="" className="min-w-0">
            {data.accounts.length === 0 ? (
              <Empty>Счетов пока нет.</Empty>
            ) : (
              <Table head={["Счёт", "Сумма журнала", "Остаток партий", "Разница", ""]} minWidth={620}>
                {[...data.accounts]
                  .sort((a, b) => Number(a.ok) - Number(b.ok))
                  .map((a) => (
                    <tr key={a.account_id} className={a.ok ? undefined : "bg-danger-soft/40"}>
                      <td className={`${td} font-mono text-xs`}>{a.account_id}</td>
                      <td className={`${td} tabular`}>{credits(a.ledger_sum)}</td>
                      <td className={`${td} tabular`}>{credits(a.lots_remaining)}</td>
                      <td className={`${td} tabular ${a.ok ? "text-muted" : "font-medium text-danger"}`}>{signed(a.ledger_sum - a.lots_remaining)}</td>
                      <td className={td}>{a.ok ? <Badge tone="success">сходится</Badge> : <Badge tone="danger">расхождение</Badge>}</td>
                    </tr>
                  ))}
              </Table>
            )}
          </Card>
          <Card title="Висящие резервы" bodyClassName="" className="min-w-0">
            {data.stale_holds.length === 0 ? (
              <Empty>Висящих резервов нет.</Empty>
            ) : (
              <>
                <p className="px-4 pt-3 text-xs text-muted">Резерв старше TTL. Тик вернёт его сам, если задание завершилось или пропало.</p>
                <Table head={["Задание", "Режим", "Сумма", "Поставлен"]} minWidth={560}>
                  {data.stale_holds.map((h, i) => (
                    <tr key={`${h.job_id}-${i}`}>
                      <td className={`${td} font-mono text-xs`}>{h.job_id ?? "—"}</td>
                      <td className={td}>
                        <ModeBadge mode={h.mode} />
                      </td>
                      <td className={`${td} tabular`}>{credits(h.amount)}</td>
                      <td className={`${td} whitespace-nowrap`}>
                        {fmtDateTime(h.created_at)} <span className="text-muted">· {hoursAgo(h.created_at)} ч назад</span>
                      </td>
                    </tr>
                  ))}
                </Table>
              </>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
