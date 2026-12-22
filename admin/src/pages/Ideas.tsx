import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AlertTriangle, Clock, Layers, MessageSquareText, Paperclip, RefreshCw } from "lucide-react";
import { buildPath } from "../api";
import { useApi } from "../useApi";
import { useQueryState } from "../useQueryState";
import { useSession } from "../session";
import { canAccess } from "../roles";
import type { IdeaList, IdeaQueueItem, IdeaSection, IdeaStatus, IdeaType } from "../types";
import { fmtDateTime, fmtNum } from "../format";
import { FLAGS, IDEA_SECTION, IDEA_STATUS, IDEA_TYPE, personName, refreshIdeaCounts, replyDue } from "../ideas";
import SearchInput from "../components/SearchInput";
import { selectCls } from "../components/selectCls";
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Pagination, Spinner, Table, td } from "../components/ui";

import { AgentLabel, TriageLabels } from "./ideas/TriagePanel";

const LIMIT = 50;

export function IdeaStatusBadge({ status }: { status: IdeaStatus }) {
  const [label, tone] = IDEA_STATUS[status] ?? [status, "neutral" as const];
  return <Badge tone={tone}>{label}</Badge>;
}

export function ReplyTimer({ due, repliedAt, status, daysLeft }: { due: string | null; repliedAt?: string | null; status: IdeaStatus; daysLeft?: number | null }) {
  const d = replyDue(due, repliedAt, status, daysLeft);
  const color = d.tone === "danger" ? "text-danger" : d.tone === "warning" ? "text-warning" : d.tone === "success" ? "text-success" : "text-ink-2";
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium ${color}`} title={due ? `Первый ответ — до ${fmtDateTime(due)} (14 календарных дней)` : undefined}>
      {d.overdue ? <AlertTriangle className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
      {d.text}
    </span>
  );
}

function Chip({ active, onClick, children, tone }: { active: boolean; onClick: () => void; children: ReactNode; tone?: "danger" }) {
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

function Row({ it }: { it: IdeaQueueItem }) {
  const navigate = useNavigate();
  return (
    <tr className="cursor-pointer hover:bg-panel" onClick={() => navigate(`/ideas/${it.id}`)}>
      <td className={`${td} tabular w-16 text-ink-2`}>№{it.number}</td>
      <td className={`${td} max-w-[340px]`}>
        <Link to={`/ideas/${it.id}`} onClick={(e) => e.stopPropagation()} className="break-words font-medium text-ink hover:text-accent-text">
          {it.title}
        </Link>
        <div className="mt-1 flex flex-wrap gap-1 empty:hidden">
          {it.overdue && <Badge tone="danger">Без ответа 14 дней</Badge>}
          {it.submitted_by_agent && (
            <AgentLabel name={it.agent_name} />
          )}
          {it.has_attachment && (
            <Badge tone="neutral" title="Есть вложение">
              <Paperclip className="mr-0.5 h-3 w-3" /> Вложение
            </Badge>
          )}
          {it.merged_count > 0 && (
            <Badge tone="accent" title="Сколько дублей объединено с этой идеей">
              <Layers className="mr-0.5 h-3 w-3" /> +{it.merged_count}
            </Badge>
          )}
        </div>
        <TriageLabels triage={it.triage} restricted={it.restricted} />
      </td>
      <td className={`${td} max-w-[200px]`}>
        <div>{IDEA_SECTION[it.section] ?? it.section}</div>
        <div className="text-xs text-muted">{IDEA_TYPE[it.type] ?? it.type}</div>
      </td>
      <td className={`${td} max-w-[200px]`}>
        <div className="break-words">{personName(it.author)}</div>
        {it.author?.name && <div className="break-all text-xs text-muted">{it.author.email}</div>}
      </td>
      <td className={td}>
        <IdeaStatusBadge status={it.status} />
      </td>
      <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(it.created_at)}</td>
      <td className={td}>
        <ReplyTimer due={it.first_reply_due} repliedAt={it.first_reply_at} status={it.status} daysLeft={it.days_left} />
      </td>
      <td className={`${td} max-w-[160px]`}>
        {it.assignee ? <span className="block break-words" title={it.assignee.email}>{personName(it.assignee)}</span> : <span className="text-subtle">не назначен</span>}
      </td>
    </tr>
  );
}

/** Телефон: карточки вместо широкой таблицы — без горизонтальной прокрутки */
function MobileItem({ it }: { it: IdeaQueueItem }) {
  return (
    <li>
      <Link to={`/ideas/${it.id}`} className="block px-4 py-3 hover:bg-panel">
        <div className="flex items-start gap-2">
          <span className="tabular shrink-0 text-sm text-ink-2">№{it.number}</span>
          <span className="min-w-0 flex-1 break-words text-sm font-medium text-ink">{it.title}</span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <IdeaStatusBadge status={it.status} />
          {it.overdue && <Badge tone="danger">Без ответа 14 дней</Badge>}
          {it.submitted_by_agent && <AgentLabel name={it.agent_name} />}
          {it.has_attachment && <Badge><Paperclip className="mr-0.5 h-3 w-3" /> Вложение</Badge>}
          {it.merged_count > 0 && <Badge tone="accent"><Layers className="mr-0.5 h-3 w-3" /> +{it.merged_count}</Badge>}
        </div>
        <TriageLabels triage={it.triage} restricted={it.restricted} />
        <div className="mt-1.5 text-xs text-muted">
          {IDEA_SECTION[it.section] ?? it.section} · {IDEA_TYPE[it.type] ?? it.type}
        </div>
        <div className="mt-0.5 break-words text-xs text-muted">
          {personName(it.author)} · <span className="tabular">{fmtDateTime(it.created_at)}</span>
        </div>
        <div className="mt-1">
          <ReplyTimer due={it.first_reply_due} repliedAt={it.first_reply_at} status={it.status} daysLeft={it.days_left} />
        </div>
      </Link>
    </li>
  );
}

export default function Ideas() {
  const [qs, set] = useQueryState(["status", "section", "type", "assignee", "overdue", "flag", "q", "offset"] as const);
  const offset = Number(qs.offset) || 0;
  const { me } = useSession();
  const path = buildPath("/admin/ideas", {
    status: qs.status || undefined,
    section: qs.section || undefined,
    type: qs.type || undefined,
    assignee: qs.assignee || undefined,
    overdue: qs.overdue ? 1 : undefined,
    q: qs.q || undefined,
    flag: qs.flag || undefined,
    limit: LIMIT,
    offset,
  });
  const { data, error, loading, reload } = useApi<IdeaList>(path);
  const counts = data?.counters;
  // Уведомление после удаления идеи (state от карточки); state сразу очищаем, чтобы не всплывало при «назад»
  const location = useLocation();
  const [notice, setNotice] = useState<string | null>(() => (location.state as { notice?: string } | null)?.notice ?? null);
  useEffect(() => {
    if (!notice) return;
    window.history.replaceState({ ...window.history.state, usr: null }, "");
    const timer = window.setTimeout(() => setNotice(null), 8000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        reload();
        void refreshIdeaCounts();
      }
    }, 30_000);
    return () => clearInterval(id);
  }, [reload]);

  const tiles: [string, number | undefined, Partial<Record<"status" | "assignee" | "overdue" | "flag", string>>, boolean?][] = [
    ["Новые", counts?.submitted, { status: "submitted" }],
    ["На рассмотрении", counts?.in_review, { status: "in_review" }],
    ["Без ответа 14 дней", counts?.overdue, { overdue: "1" }, true],
    ["Мои", counts?.mine, { assignee: "me" }],
    ["В плане", counts?.planned, { status: "planned" }],
    ["Реализовано", counts?.done, { status: "done" }],
    ["С флагами", counts?.flagged, { flag: "any", status: "open" }, true],
  ];
  const filtered = !!(qs.status || qs.section || qs.type || qs.assignee || qs.overdue || qs.flag || qs.q);

  return (
    <>
      <PageHeader
        title="Идеи"
        subtitle="Предложения пользователей из «Лампочки». Первый ответ автору — в течение 14 календарных дней."
        actions={
          <>
            {canAccess(me?.roles, "idea_templates") && (
              <Link to="/idea-templates" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-card px-4 text-sm font-medium text-ink ring-1 ring-line-strong hover:bg-panel-2">
                <MessageSquareText className="h-4 w-4" /> Шаблоны ответов
              </Link>
            )}
            <Button onClick={() => { reload(); void refreshIdeaCounts(); }} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить
            </Button>
          </>
        }
      />
      {notice && (
        <div role="status" className="mb-4 rounded-xl bg-success-soft px-4 py-2.5 text-sm text-success" data-testid="ideas-notice">
          {notice}
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {tiles.map(([label, n, patch, danger]) => {
          const active = Object.entries(patch).every(([k, v]) => qs[k as keyof typeof qs] === v);
          return (
            <button
              key={label}
              type="button"
              aria-pressed={active}
              onClick={() => set(active ? { status: "", assignee: "", overdue: "", flag: "" } : { status: "", assignee: "", overdue: "", flag: "", ...patch })}
              className={`rounded-2xl border bg-card px-4 py-3 text-left transition-colors hover:bg-panel ${active ? "border-accent ring-2 ring-accent/20" : "border-line"}`}
            >
              <div className="text-xs text-muted sm:text-sm">{label}</div>
              <div className={`tabular mt-0.5 text-2xl font-semibold ${danger && Number(n) > 0 ? "text-danger" : "text-ink"}`}>{n === undefined ? (counts ? "—" : "…") : fmtNum(n)}</div>
            </button>
          );
        })}
      </div>

      <Card bodyClassName="">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3 sm:p-4">
          <SearchInput value={qs.q} onChange={(q) => set({ q })} placeholder="Текст, номер или почта автора" className="w-full sm:w-72" />
          <select aria-label="Статус" className={selectCls} value={qs.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">Все статусы</option>
            <option value="open">Открытые</option>
            {(Object.keys(IDEA_STATUS) as IdeaStatus[]).map((s) => (
              <option key={s} value={s}>{IDEA_STATUS[s][0]}</option>
            ))}
          </select>
          <select aria-label="Раздел" className={selectCls} value={qs.section} onChange={(e) => set({ section: e.target.value })}>
            <option value="">Все разделы</option>
            {(Object.keys(IDEA_SECTION) as IdeaSection[]).map((s) => (
              <option key={s} value={s}>{IDEA_SECTION[s]}</option>
            ))}
          </select>
          <select aria-label="Тип" className={selectCls} value={qs.type} onChange={(e) => set({ type: e.target.value })}>
            <option value="">Все типы</option>
            {(Object.keys(IDEA_TYPE) as IdeaType[]).map((s) => (
              <option key={s} value={s}>{IDEA_TYPE[s]}</option>
            ))}
          </select>
          <select aria-label="Флаг разбора" className={selectCls} value={qs.flag} onChange={(e) => set({ flag: e.target.value })}>
            <option value="">Все флаги</option><option value="any">С любыми флагами</option>
            {Object.entries(FLAGS).map(([v, [label]]) => <option key={v} value={v}>{label}</option>)}
          </select>
          <div className="flex flex-wrap gap-2">
            <Chip active={qs.assignee === "me"} onClick={() => set({ assignee: qs.assignee === "me" ? "" : "me" })}>Мои</Chip>
            <Chip active={qs.assignee === "none"} onClick={() => set({ assignee: qs.assignee === "none" ? "" : "none" })}>Без исполнителя</Chip>
            <Chip active={!!qs.overdue} tone="danger" onClick={() => set({ overdue: qs.overdue ? "" : "1" })}>
              <AlertTriangle className="h-3.5 w-3.5" /> Просроченные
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
              <Empty>{filtered ? "Идей не найдено" : "Идей пока нет"}</Empty>
            ) : (
              <>
                <ul className="divide-y divide-line md:hidden" aria-label="Идеи">
                  {data.items.map((it) => (
                    <MobileItem key={it.id} it={it} />
                  ))}
                </ul>
                <div className="hidden md:block">
                  <Table head={["№", "Идея", "Раздел и тип", "Автор", "Статус", "Подана", "Первый ответ", "Исполнитель"]} minWidth={1120}>
                    {data.items.map((it) => (
                      <Row key={it.id} it={it} />
                    ))}
                  </Table>
                </div>
              </>
            )}
            <Pagination total={data.total} limit={LIMIT} offset={offset} onChange={(o) => set({ offset: String(o || "") })} />
          </>
        )}
      </Card>
      <p className="mt-3 text-xs text-muted">Порядок: сначала просроченные без ответа, затем новые, затем на рассмотрении, затем по дате подачи.</p>
    </>
  );
}
