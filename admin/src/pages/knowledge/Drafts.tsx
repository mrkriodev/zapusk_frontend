import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ChevronDown, FilePlus2, RefreshCw } from "lucide-react";
import { api, ApiError, buildPath } from "../../api";
import { useApi } from "../../useApi";
import { useQueryState } from "../../useQueryState";
import { useSession } from "../../session";
import { canAccess } from "../../roles";
import { fmtDateTime, fmtNum } from "../../format";
import { selectCls } from "../../components/selectCls";
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Spinner, Table, td } from "../../components/ui";
import {
  actorLabel,
  BUILD_ERROR,
  canBuildDraft,
  DRAFT_STATUS,
  excludedText,
  markDraftsDisabled,
  ROW_STATUS_SHORT,
  SD_BASE,
  summaryText,
  TOPIC_STATE,
  useDraftsAccess,
  type SdBrief,
  type SdDraft,
  type SdStatus,
  type SdTopic,
  type SdTopics,
} from "../../spravochnikDrafts";
import { KnowledgeTabs } from "./common";

const STATUSES: SdStatus[] = ["draft", "returned", "approved", "rejected"];

export function DraftStatusBadge({ status }: { status: SdStatus }) {
  const [label, tone] = DRAFT_STATUS[status] ?? [status, "neutral" as const];
  return <Badge tone={tone}>{label}</Badge>;
}

/** «Проверка» в списке: ждёт / итог ИИ-инженера, красная метка при «не сошлось» */
export function LabCell({ d }: { d: SdBrief }) {
  if (!d.lab_checked) return <Badge tone="neutral">ждёт проверки</Badge>;
  const fail = d.lab_summary?.fail ?? 0;
  return (
    <div className="min-w-0">
      {fail > 0 && (
        <div className="mb-1">
          <Badge tone="danger">не сошлось: {fail}</Badge>
        </div>
      )}
      <ul className="tabular space-y-0.5 whitespace-nowrap text-xs text-ink-2">
        <li>сошлось {fmtNum(d.lab_summary?.ok ?? 0)}</li>
        <li>не сошлось {fmtNum(fail)}</li>
        <li>проверить не могу {fmtNum(d.lab_summary?.unknown ?? 0)}</li>
      </ul>
    </div>
  );
}

/** Ошибка сборки черновика по теме: текст по коду, у no_confirmed_facts — разбивка строк и отброшенных фрагментов */
function BuildError({ error }: { error: ApiError }) {
  const stats = (error.detail?.stats ?? null) as { by_status?: Record<string, number>; excluded?: Record<string, number>; excluded_labels?: Record<string, string> } | null;
  const by = Object.entries(stats?.by_status ?? {}).filter(([, n]) => n > 0);
  const ex = excludedText(stats?.excluded, stats?.excluded_labels);
  return (
    <div role="alert" className="mt-2 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
      <span title={error.code}>{BUILD_ERROR[error.code] ?? error.message}</span>
      {(by.length > 0 || ex.length > 0) && (
        <div className="mt-1 space-y-0.5 text-xs text-ink-2">
          {by.length > 0 && <div>Строки: {by.map(([k, n]) => `${ROW_STATUS_SHORT[k] ?? k} — ${fmtNum(n)}`).join(" · ")}</div>}
          {ex.length > 0 && <div>Отброшено фрагментов: {ex.join(" · ")}</div>}
        </div>
      )}
    </div>
  );
}

function TopicItem({ t, canBuild, onBuilt }: { t: SdTopic; canBuild: boolean; onBuilt: (d: SdDraft) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [label, tone] = TOPIC_STATE[t.state] ?? [t.state, "neutral" as const];
  const build = async () => {
    setBusy(true);
    setError(null);
    try {
      onBuilt(await api<SdDraft>(`${SD_BASE}/drafts`, { method: "POST", body: { topic: t.slug } }));
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, "unknown", String(e)));
      setBusy(false);
    }
  };
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="break-words font-medium text-ink">{t.title}</span>
            {t.reserve && <Badge tone="neutral">запасная</Badge>}
            <Badge tone={tone}>{label}</Badge>
          </div>
          <div className="mt-0.5 break-words text-xs text-muted">
            {t.section}/{t.slug}
            {t.concept && <> · {t.concept}</>}
          </div>
          {t.reason && (t.state === "duplicate" || t.state === "excluded") && <div className="mt-0.5 break-words text-xs text-ink-2">{t.reason}</div>}
        </div>
        {canBuild && t.state === "available" && (
          <Button size="sm" onClick={build} disabled={busy}>
            <FilePlus2 className="h-4 w-4" /> {busy ? "Собираем…" : "Собрать черновик"}
          </Button>
        )}
      </div>
      {error && <BuildError error={error} />}
    </li>
  );
}

function Topics({ canBuild }: { canBuild: boolean }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const { data, error, reload } = useApi<SdTopics>(open ? `${SD_BASE}/topics` : null);
  const free = data?.items.filter((t) => t.state === "available").length;
  return (
    <Card bodyClassName="p-0" className="mb-4">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 rounded-3xl px-4 py-3 text-left hover:bg-panel focus-visible:outline-2 focus-visible:outline-accent sm:px-5"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-ink">Темы</span>
          <span className="block break-words text-xs text-muted">
            {data ? `Всего ${fmtNum(data.items.length)}, свободно ${fmtNum(free)}` : "Список тем Справочника и сборка черновика по свободной теме"}
          </span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="border-t border-line">
          {error && !data ? (
            <div className="p-4">
              <ErrorBox error={error} onRetry={reload} />
            </div>
          ) : !data ? (
            <Spinner />
          ) : data.items.length === 0 ? (
            <div className="p-4 text-sm text-muted">Тем пока нет</div>
          ) : (
            <ul className="divide-y divide-line">
              {data.items.map((t) => (
                <TopicItem key={t.slug} t={t} canBuild={canBuild} onBuilt={(d) => navigate(`/knowledge/drafts/${d.id}`)} />
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}

function Title({ d }: { d: SdBrief }) {
  return (
    <>
      <Link to={`/knowledge/drafts/${d.id}`} onClick={(e) => e.stopPropagation()} className="break-words font-medium text-ink hover:text-accent-text">
        {d.title}
      </Link>
      <div className="mt-0.5 break-words text-xs text-muted">
        {d.section}/<wbr />
        {d.slug}
      </div>
    </>
  );
}

function Facts({ d }: { d: SdBrief }) {
  return (
    <div className="tabular text-sm">
      <div className="text-ink">подтверждено {fmtNum(d.confirmed_count)}</div>
      <div className={d.flagged_count > 0 ? "text-warning" : "text-muted"}>с пометками {fmtNum(d.flagged_count)}</div>
    </div>
  );
}

export default function Drafts() {
  const { me } = useSession();
  const navigate = useNavigate();
  const { v: access, retry: retryAccess } = useDraftsAccess(me?.roles);
  const enabled = access === null ? null : access === "on";
  const [qs, set] = useQueryState(["status", "lab"] as const);
  const path = enabled ? buildPath(`${SD_BASE}/drafts`, { status: qs.status || undefined, lab: qs.lab || undefined, limit: 100 }) : null;
  const { data, error, loading, reload } = useApi<{ items: SdBrief[] }>(path);
  const filtered = !!(qs.status || qs.lab);
  const fullCore = canAccess(me?.roles, "knowledge");

  const off = error?.code === "feature_disabled";
  useEffect(() => {
    if (off) markDraftsDisabled();
  }, [off]);
  if (access === "fail" && !off) return <ErrorBox error="Не удалось проверить раздел черновиков. Повторите позже." onRetry={retryAccess} />;
  if (enabled === false || off) return <Navigate to={fullCore ? "/knowledge" : "/"} replace />;
  if (enabled === null) return <Spinner />;
  const items = data?.items ?? [];

  return (
    <>
      <PageHeader
        title={fullCore ? "Ядро знаний" : "Черновики Справочника"}
        subtitle="Черновики статей Справочника: факты с источниками, проверка ИИ-инженера Лаборатории и решение человека. Здесь ничего не публикуется."
        actions={
          <Button onClick={reload} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить
          </Button>
        }
      />
      <KnowledgeTabs />
      <Topics canBuild={canBuildDraft(me?.roles)} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select aria-label="Статус" className={`${selectCls} w-full sm:w-auto`} value={qs.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="">Все статусы</option>
          {STATUSES.map((k) => (
            <option key={k} value={k}>
              {DRAFT_STATUS[k][0]}
            </option>
          ))}
        </select>
        <select aria-label="Проверка" className={`${selectCls} w-full sm:w-auto`} value={qs.lab} onChange={(e) => set({ lab: e.target.value })}>
          <option value="">Любая проверка</option>
          <option value="pending">Ждёт проверки</option>
          <option value="done">Проверен</option>
        </select>
        {filtered && (
          <Button variant="ghost" size="sm" onClick={() => set({ status: "", lab: "" })}>
            Сбросить фильтры
          </Button>
        )}
      </div>

      {error && !data ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : !data ? (
        <Spinner />
      ) : items.length === 0 ? (
        <Empty>{filtered ? "По этим условиям черновиков нет" : "Черновиков пока нет"}</Empty>
      ) : (
        <Card bodyClassName="p-0">
          <div className="hidden lg:block">
            <Table head={["Статья", "Статус", "Факты", "Проверка", "Кто собрал", "Создан", "Решение"]} minWidth={1040}>
              {items.map((d) => (
                <tr key={d.id} className="cursor-pointer hover:bg-panel" onClick={() => navigate(`/knowledge/drafts/${d.id}`)}>
                  <td className={`${td} min-w-[240px] max-w-[320px]`}>
                    <Title d={d} />
                  </td>
                  <td className={td}>
                    <DraftStatusBadge status={d.status} />
                  </td>
                  <td className={`${td} whitespace-nowrap`}>
                    <Facts d={d} />
                  </td>
                  <td className={td}>
                    <LabCell d={d} />
                  </td>
                  <td className={`${td} max-w-[180px] break-words text-ink-2`}>{actorLabel(d.created_by)}</td>
                  <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(d.created_at)}</td>
                  <td className={`${td} max-w-[180px] break-words text-ink-2`}>
                    {d.decided_by ?? "—"}
                    {d.decided_at && <div className="tabular whitespace-nowrap text-xs text-muted">{fmtDateTime(d.decided_at)}</div>}
                  </td>
                </tr>
              ))}
            </Table>
          </div>
          <ul className="divide-y divide-line lg:hidden">
            {items.map((d) => (
              <li key={d.id} className="px-4 py-3">
                <Title d={d} />
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <DraftStatusBadge status={d.status} />
                  {!d.lab_checked ? <Badge tone="neutral">ждёт проверки</Badge> : (d.lab_summary?.fail ?? 0) > 0 && <Badge tone="danger">не сошлось: {d.lab_summary?.fail}</Badge>}
                </div>
                {d.lab_checked && <div className="tabular mt-1 break-words text-xs text-ink-2">{summaryText(d.lab_summary)}</div>}
                <div className="tabular mt-1 break-words text-xs text-muted">
                  Факты: подтверждено {fmtNum(d.confirmed_count)}, с пометками {fmtNum(d.flagged_count)} · {actorLabel(d.created_by)} · {fmtDateTime(d.created_at)}
                  {d.decided_by && <> · решение: {d.decided_by}{d.decided_at && `, ${fmtDateTime(d.decided_at)}`}</>}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
