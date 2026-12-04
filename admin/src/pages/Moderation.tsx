import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, BookText, CircleCheck, CircleHelp, Clock, Flag, OctagonAlert, RefreshCw, ShieldAlert, SpellCheck, Star } from "lucide-react";
import { buildPath } from "../api";
import { useApi } from "../useApi";
import { useQueryState } from "../useQueryState";
import { useSession } from "../session";
import { canAccess } from "../roles";
import type { AutocheckLevel, QueueItem, QueueList } from "../types";
import { fmtDateTime, fmtNum } from "../format";
import { AUTOCHECK_LEVEL, CHECK_LABEL, LISTING_STATUS, dueLabel, refreshModerationCounts, useNow } from "../moderation";
import SearchInput from "../components/SearchInput";
import { selectCls } from "../components/selectCls";
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Pagination, Spinner, Table, td } from "../components/ui";

const LIMIT = 50;

export function ListingStatusBadge({ status }: { status: string }) {
  const [label, tone] = LISTING_STATUS[status as keyof typeof LISTING_STATUS] ?? [status, "neutral" as const];
  return <Badge tone={tone}>{label}</Badge>;
}

export function DueTimer({ due, status, workdays, compact }: { due: string; status: string; workdays?: number | null; compact?: boolean }) {
  const now = useNow();
  if (status !== "pending") return <span className="text-subtle">—</span>;
  const d = dueLabel(due, now, workdays, compact);
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium ${d.overdue ? "text-danger" : d.soon ? "text-warning" : "text-ink-2"}`}
      title={`Срок: ${fmtDateTime(due)} — по производственному календарю${d.exact ? "" : " (счёт в браузере: только будни, без праздников)"}`}
    >
      {d.overdue ? <AlertTriangle className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
      {d.text}
    </span>
  );
}

export function AutocheckBadge({ level, codes, lrd }: { level?: AutocheckLevel | null; codes?: string[]; lrd?: boolean }) {
  if (!level) return <span className="text-xs text-subtle">не проверялась</span>;
  const [label, tone] = AUTOCHECK_LEVEL[level] ?? [level, "warning" as const];
  const Icon = level === "stop" ? OctagonAlert : level === "doubt" ? CircleHelp : CircleCheck;
  return (
    <div className="min-w-0">
      <Badge tone={tone}>
        <Icon className="mr-0.5 h-3 w-3" /> {label}
      </Badge>
      {lrd && <span className="ml-1"><Badge tone="warning" title="Параметры ЖРД: заявка поднята в очереди">ЖРД</Badge></span>}
      {level !== "clean" && codes && codes.length > 0 && (
        <div className="mt-1 line-clamp-2 text-xs text-muted" title={codes.join(", ")}>
          {codes.map((c) => CHECK_LABEL[c] ?? c).join(", ")}
        </div>
      )}
    </div>
  );
}

function Chip({ active, onClick, children, tone }: { active: boolean; onClick: () => void; children: React.ReactNode; tone?: "danger" }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors ${
        active ? (tone === "danger" ? "bg-danger-strong text-white" : "bg-ink text-surface") : "bg-card text-ink-2 ring-1 ring-line-strong hover:bg-panel-2"
      }`}
    >
      {children}
    </button>
  );
}

function Row({ it }: { it: QueueItem }) {
  const navigate = useNavigate();
  return (
    <tr className="cursor-pointer hover:bg-panel" onClick={() => navigate(`/moderation/${it.id}`)}>
      <td className={`${td} max-w-[320px]`}>
        <Link to={`/moderation/${it.id}`} onClick={(e) => e.stopPropagation()} className="line-clamp-2 font-medium text-ink hover:text-accent-text">
          {it.title}
        </Link>
        <div className="mt-0.5 text-xs text-muted">
          <span className="tabular">v{it.version}</span> · ревизия {it.revision_n}
        </div>
        <div className="mt-1 flex flex-wrap gap-1 empty:hidden">
          {it.overdue && it.status === "pending" && <Badge tone="danger">Просрочена</Badge>}
          {it.priority && (
            <Badge tone="accent" title="Платный тариф — срок 1 рабочий день">
              <Star className="mr-0.5 h-3 w-3" /> Приоритет
            </Badge>
          )}
          {it.is_update && <Badge tone="warning">Правка опубликованной</Badge>}
          {it.export_review && (
            <Badge tone="warning" title="Передана в экспортный контроль">
              <ShieldAlert className="mr-0.5 h-3 w-3" /> Экспортный контроль
            </Badge>
          )}
        </div>
      </td>
      <td className={`${td} max-w-[190px]`}>
        <AutocheckBadge level={it.autocheck_level} codes={it.autocheck_codes} lrd={it.lrd_priority} />
      </td>
      <td className={`${td} max-w-[200px]`}>
        <div className="truncate" title={it.author.email}>{it.author.name || it.author.email}</div>
        {it.author.name && <div className="truncate text-xs text-muted">{it.author.email}</div>}
      </td>
      <td className={td}>
        <ListingStatusBadge status={it.status} />
      </td>
      <td className={`${td} tabular text-ink-2`}>{fmtDateTime(it.submitted_at)}</td>
      <td className={td}>
        <DueTimer due={it.due_at} status={it.status} workdays={it.due_workdays_left} compact />
      </td>
      <td className={`${td} max-w-[160px]`}>
        {it.assignee ? <span className="block truncate" title={it.assignee.email}>{it.assignee.name || it.assignee.email}</span> : <span className="text-subtle">не назначен</span>}
      </td>
    </tr>
  );
}

export default function Moderation() {
  const [qs, set] = useQueryState(["status", "assignee", "overdue", "export_review", "autocheck", "q", "offset"] as const);
  const offset = Number(qs.offset) || 0;
  const status = qs.status || "pending";
  const { me } = useSession();
  const path = buildPath("/admin/moderation/queue", {
    status: status === "all" ? undefined : status,
    assignee: qs.assignee || undefined,
    overdue: qs.overdue ? 1 : undefined,
    export_review: qs.export_review ? 1 : undefined,
    autocheck: qs.autocheck || undefined,
    q: qs.q || undefined,
    limit: LIMIT,
    offset,
  });
  const { data, error, loading, reload } = useApi<QueueList>(path);
  const counts = data?.counters;

  // Очередь живая: обновляем раз в 30 с, пока вкладка открыта
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        reload();
        void refreshModerationCounts();
      }
    }, 30_000);
    return () => clearInterval(id);
  }, [reload]);

  return (
    <>
      <PageHeader
        title="Модерация Моделплейса"
        subtitle="Заявки на размещение моделей. Срок проверки — 3 рабочих дня, для платных тарифов — 1 рабочий день (по производственному календарю)."
        actions={
          <>
            {canAccess(me?.roles, "terms") && (
              <Link to="/terms" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-card px-4 text-sm font-medium text-ink ring-1 ring-line-strong hover:bg-panel-2">
                <SpellCheck className="h-4 w-4" /> Словари
              </Link>
            )}
            {canAccess(me?.roles, "reasons") && (
              <Link to="/reasons" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-card px-4 text-sm font-medium text-ink ring-1 ring-line-strong hover:bg-panel-2">
                <BookText className="h-4 w-4" /> Правила
              </Link>
            )}
            <Button onClick={() => { reload(); void refreshModerationCounts(); }} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить
            </Button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["На проверке", counts?.pending, "", ""],
          ["Просрочено", counts?.overdue, "danger", ""],
          ["Стоп по автопроверке", counts?.stop, "danger", ""],
          ["Мои в работе", counts?.mine, "", ""],
        ].map(([label, n, tone]) => (
          <div key={label as string} className="rounded-2xl border border-line bg-card px-4 py-3">
            <div className="text-xs text-muted sm:text-sm">{label}</div>
            <div className={`tabular mt-0.5 text-2xl font-semibold ${tone === "danger" && Number(n) > 0 ? "text-danger" : "text-ink"}`}>{n === undefined ? (counts ? "—" : "…") : fmtNum(n as number)}</div>
          </div>
        ))}
      </div>

      <Card bodyClassName="">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3 sm:p-4">
          <SearchInput value={qs.q} onChange={(q) => set({ q })} placeholder="Название, почта автора или ID" className="w-full sm:w-72" />
          <select aria-label="Статус" className={selectCls} value={status} onChange={(e) => set({ status: e.target.value === "pending" ? "" : e.target.value })}>
            <option value="pending">На проверке</option>
            <option value="changes_requested">На доработке</option>
            <option value="rejected">Отклонённые</option>
            <option value="published">Опубликованные</option>
            <option value="withdrawn">Отозванные</option>
            <option value="all">Все статусы</option>
          </select>
          <select aria-label="Автопроверка" className={selectCls} value={qs.autocheck} onChange={(e) => set({ autocheck: e.target.value })}>
            <option value="">Автопроверка: любая</option>
            <option value="stop">Стоп</option>
            <option value="doubt">Сомнение</option>
            <option value="clean">Чисто</option>
          </select>
          <div className="flex flex-wrap gap-2">
            <Chip active={qs.assignee === "me"} onClick={() => set({ assignee: qs.assignee === "me" ? "" : "me" })}>
              Мои
            </Chip>
            <Chip active={qs.assignee === "none"} onClick={() => set({ assignee: qs.assignee === "none" ? "" : "none" })}>
              Без исполнителя
            </Chip>
            <Chip active={!!qs.overdue} tone="danger" onClick={() => set({ overdue: qs.overdue ? "" : "1" })}>
              <AlertTriangle className="h-3.5 w-3.5" /> Просроченные
            </Chip>
            <Chip active={!!qs.export_review} onClick={() => set({ export_review: qs.export_review ? "" : "1" })}>
              <Flag className="h-3.5 w-3.5" /> Экспортный контроль
            </Chip>
          </div>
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
              <Empty>{status === "pending" && !qs.q && !qs.assignee && !qs.overdue && !qs.export_review && !qs.autocheck ? "Очередь пуста — все заявки проверены" : "Заявок не найдено"}</Empty>
            ) : (
              <Table head={["Заявка", "Автопроверка", "Автор", "Статус", "Подана", "Срок", "Исполнитель"]} minWidth={1060}>
                {data.items.map((it) => (
                  <Row key={it.id} it={it} />
                ))}
              </Table>
            )}
            <Pagination total={data.total} limit={LIMIT} offset={offset} onChange={(o) => set({ offset: String(o || "") })} />
          </>
        )}
      </Card>
      <p className="mt-3 text-xs text-muted">Порядок: сначала просроченные, затем «Стоп» по автопроверке, затем приоритетные, затем по дате подачи. Срок — 3 рабочих дня по производственному календарю РФ.</p>
    </>
  );
}
