import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AlertTriangle, Clock, RefreshCw, WalletCards } from "lucide-react";
import { buildPath } from "../../api";
import { useApi } from "../../useApi";
import { useQueryState } from "../../useQueryState";
import { fmtDate, fmtDateTime, fmtNum } from "../../format";
import { dueLabel, useNow } from "../../moderation";
import { CHECK_KIND, CHECK_KINDS, CHECK_RESULT, ORG_STATUS, processName, refreshFactoryCounts, useCatalog, type AdminOrgItem, type CheckKind, type CheckResult, type OrgStatus } from "../../factory";
import SearchInput from "../../components/SearchInput";
import FactoryTabs from "./Tabs";
import { selectCls } from "../../components/selectCls";
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Pagination, Spinner, Table, td } from "../../components/ui";

const LIMIT = 50;

export function OrgStatusBadge({ status }: { status: OrgStatus }) {
  const [label, tone] = ORG_STATUS[status] ?? [status, "neutral" as const];
  return <Badge tone={tone}>{label}</Badge>;
}

const DOT: Record<CheckResult | "none", string> = {
  none: "bg-panel-3 ring-1 ring-line-strong",
  pending: "bg-subtle",
  ok: "bg-success",
  warning: "bg-warning",
  fail: "bg-danger",
};

/** Пять отметок проверки в строке очереди */
export function CheckDots({ checks }: { checks: Partial<Record<CheckKind, CheckResult | null>> }) {
  return (
    <div className="flex items-center gap-1.5">
      {CHECK_KINDS.map((k) => {
        const r = checks[k] ?? null;
        const title = `${CHECK_KIND[k].label}: ${r ? CHECK_RESULT[r][0] : "не отмечена"}`;
        return <span key={k} title={title} aria-label={title} className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT[r ?? "none"]}`} />;
      })}
    </div>
  );
}

export function OrgDue({ due, status, overdue, workdays, hideEmpty }: { due: string | null; workdays?: number | null; status: OrgStatus; overdue?: boolean; hideEmpty?: boolean }) {
  const now = useNow();
  if (status !== "submitted" || !due) return hideEmpty ? null : <span className="text-subtle">—</span>;
  const d = dueLabel(due, now, workdays, true);
  const late = overdue ?? d.overdue;
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium ${late ? "text-danger" : d.soon ? "text-warning" : "text-ink-2"}`} title={`Срок: ${fmtDateTime(due)} — 3 рабочих дня по производственному календарю`}>
      {late ? <AlertTriangle className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
      {d.text}
    </span>
  );
}

function Chip({ active, onClick, children, tone }: { active: boolean; onClick: () => void; children: React.ReactNode; tone?: "danger" }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition-colors ${
        active ? (tone === "danger" ? "bg-danger-strong text-white" : "bg-ink text-surface") : "bg-card text-ink-2 ring-1 ring-line-strong hover:bg-panel-2"
      }`}
    >
      {children}
    </button>
  );
}

function Name({ it }: { it: AdminOrgItem }) {
  return (
    <>
      <Link to={`/factory/${it.id}`} onClick={(e) => e.stopPropagation()} className="line-clamp-2 font-medium text-ink hover:text-accent-text">
        {it.short_name || it.legal_name}
      </Link>
      <div className="mt-0.5 text-xs text-muted">
        <span className="tabular">ИНН {it.inn ?? "—"}</span>
        {it.city && <> · {it.city}</>}
      </div>
      {(it.overdue && it.status === "submitted") || it.requisites_pending ? (
        <div className="mt-1 flex flex-wrap gap-1">
          {it.overdue && it.status === "submitted" && <Badge tone="danger">Просрочена</Badge>}
          {it.requisites_pending && (
            <Badge tone="warning" title="Проверенная организация сменила реквизиты">
              <WalletCards className="mr-0.5 h-3 w-3" /> Новые реквизиты
            </Badge>
          )}
        </div>
      ) : null}
    </>
  );
}

export default function FactoryOrgs() {
  const [qs, set] = useQueryState(["tab", "status", "q", "overdue", "offset"] as const);
  const tab = qs.tab === "orgs" ? "orgs" : "queue";
  const offset = Number(qs.offset) || 0;
  const catalog = useCatalog();
  const navigate = useNavigate();
  const location = useLocation();
  const [notice] = useState<string | null>(() => (location.state as { notice?: string } | null)?.notice ?? null);
  const status = tab === "queue" ? qs.status || "submitted" : qs.status;
  const path = buildPath("/admin/factory/orgs", {
    status: status === "all" ? undefined : status || undefined,
    q: qs.q || undefined,
    overdue: qs.overdue ? "true" : undefined,
    limit: LIMIT,
    offset,
  });
  const { data, error, loading, reload } = useApi<{ items: AdminOrgItem[]; total: number }>(path);

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        reload();
        void refreshFactoryCounts();
      }
    }, 30_000);
    return () => clearInterval(id);
  }, [reload]);

  const procs = (it: AdminOrgItem) => (
    <div className="line-clamp-2 text-sm text-ink-2" title={it.processes.map((p) => processName(catalog, p)).join(", ")}>
      {it.processes.length ? it.processes.map((p) => processName(catalog, p)).join(", ") : <span className="text-subtle">—</span>}
    </div>
  );

  useEffect(() => {
    // после обновления страницы сообщение не повторяется
    if (notice) window.history.replaceState({ ...window.history.state, usr: null }, "");
  }, [notice]);

  return (
    <>
      <PageHeader
        title="Фабрика"
        subtitle="Организации-фабриканты: проверка заявок экспортным контролем и технологом, решение менеджера Фабрики. Срок проверки — 3 рабочих дня."
        actions={
          <Button onClick={() => { reload(); void refreshFactoryCounts(); }} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить
          </Button>
        }
      />

      {notice && <div role="status" className="mb-4 rounded-xl bg-success-soft px-4 py-2.5 text-sm text-success" data-testid="orgs-notice">{notice}</div>}

      <FactoryTabs active={tab} onSelect={(id) => set({ tab: id === "queue" ? "" : id, status: "", overdue: "" })} />

      <Card bodyClassName="">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3 sm:p-4">
          <SearchInput value={qs.q} onChange={(q) => set({ q })} placeholder="Название или ИНН" className="w-full sm:w-72" />
          {tab === "queue" ? (
            <select aria-label="Статус" className={selectCls} value={status} onChange={(e) => set({ status: e.target.value === "submitted" ? "" : e.target.value })}>
              <option value="submitted">На проверке</option>
              <option value="changes_requested">Нужны исправления</option>
              <option value="submitted,changes_requested">Обе очереди</option>
            </select>
          ) : (
            <select aria-label="Статус" className={selectCls} value={qs.status} onChange={(e) => set({ status: e.target.value })}>
              <option value="">Все статусы</option>
              {(Object.keys(ORG_STATUS) as OrgStatus[]).map((s) => (
                <option key={s} value={s}>{ORG_STATUS[s][0]}</option>
              ))}
            </select>
          )}
          {tab === "queue" && (
            <Chip active={!!qs.overdue} tone="danger" onClick={() => set({ overdue: qs.overdue ? "" : "1" })}>
              <AlertTriangle className="h-3.5 w-3.5" /> Просроченные
            </Chip>
          )}
        </div>
        {error && (
          <div className="p-4">
            <ErrorBox error={error} onRetry={reload} />
          </div>
        )}
        {!data && loading && <Spinner />}
        {data && (
          <>
            {data.items.length === 0 ? (
              <Empty>{tab === "queue" && !qs.q && !qs.overdue && status === "submitted" ? "Очередь пуста — все заявки проверены" : "Организаций не найдено"}</Empty>
            ) : tab === "queue" ? (
              <Table head={["Организация", "Проверки", "Технологии", "Статус", "Подана", "Срок"]} minWidth={980}>
                {data.items.map((it) => (
                  <tr key={it.id} className="cursor-pointer hover:bg-panel" onClick={() => navigate(`/factory/${it.id}`)}>
                    <td className={`${td} max-w-[300px]`}><Name it={it} /></td>
                    <td className={td}><CheckDots checks={it.checks} /></td>
                    <td className={`${td} max-w-[220px]`}>{procs(it)}</td>
                    <td className={td}><OrgStatusBadge status={it.status} /></td>
                    <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(it.submitted_at)}</td>
                    <td className={td}><OrgDue due={it.due_at} status={it.status} overdue={it.overdue} workdays={it.due_workdays_left} /></td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Table head={["Организация", "Статус", "Технологии", "Сотрудники", "Заказы", "Создана"]} minWidth={900}>
                {data.items.map((it) => (
                  <tr key={it.id} className="cursor-pointer hover:bg-panel" onClick={() => navigate(`/factory/${it.id}`)}>
                    <td className={`${td} max-w-[300px]`}><Name it={it} /></td>
                    <td className={td}><OrgStatusBadge status={it.status} /></td>
                    <td className={`${td} max-w-[240px]`}>{procs(it)}</td>
                    <td className={`${td} tabular`}>{fmtNum(it.members_count)}</td>
                    <td className={`${td} tabular`}>{fmtNum(it.orders_count)}</td>
                    <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDate(it.created_at)}</td>
                  </tr>
                ))}
              </Table>
            )}
            <Pagination total={data.total} limit={LIMIT} offset={offset} onChange={(o) => set({ offset: String(o || "") })} />
          </>
        )}
      </Card>
      <p className="mt-3 text-xs text-muted">
        Отметки: юрлицо, бенефициары, санкционные списки, реквизиты — экспортный контроль; документы и паспорт — технолог или менеджер Фабрики. Одобряет менеджер Фабрики, когда все отметки стоят.
      </p>
    </>
  );
}
