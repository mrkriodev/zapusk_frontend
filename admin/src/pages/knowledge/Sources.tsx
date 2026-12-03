import { Link, useNavigate } from "react-router-dom";
import { Lock, Plus, RefreshCw } from "lucide-react";
import { buildPath } from "../../api";
import { useApi } from "../../useApi";
import { useQueryState } from "../../useQueryState";
import { useSession } from "../../session";
import { fmtDate, fmtNum } from "../../format";
import { canUpload, DOMAIN, DOMAINS, domainLabel, isLive, pct, personLabel, RIGHTS, SOURCE_STATUS, type KSource, type KSourceStatus, type Page } from "../../knowledge";
import SearchInput from "../../components/SearchInput";
import { selectCls } from "../../components/selectCls";
import { Button, Card, Empty, ErrorBox, PageHeader, Pagination, Spinner, Table, td } from "../../components/ui";
import { KnowledgeTabs, ProgressBar, SourceStatusBadge } from "./common";

const LIMIT = 25;

function Progress({ s }: { s: KSource }) {
  if (!s.last_job || !isLive(s.last_job)) return null;
  return (
    <div className="mt-1.5 max-w-[220px]">
      <ProgressBar value={s.last_job.progress} label={`Обработка: ${Math.floor(s.last_job.progress)} %`} />
      <div className="tabular mt-0.5 text-xs text-muted">{Math.floor(s.last_job.progress)} %</div>
    </div>
  );
}

function Title({ s }: { s: KSource }) {
  return (
    <>
      <Link to={`/knowledge/sources/${s.id}`} onClick={(e) => e.stopPropagation()} className="break-words font-medium text-ink hover:text-accent-text">
        {s.title}
      </Link>
      <div className="mt-0.5 break-words text-xs text-muted">
        {[s.authors, s.year, s.file_ext?.toUpperCase()].filter(Boolean).join(" · ") || "—"}
        {s.visibility === "internal" && (
          <span className="ml-1.5 inline-flex items-center gap-0.5 text-warning">
            <Lock className="h-3 w-3" /> внутренний
          </span>
        )}
      </div>
    </>
  );
}

export default function Sources() {
  const { me } = useSession();
  const navigate = useNavigate();
  const [qs, set] = useQueryState(["status", "domain", "q", "mine", "offset"] as const);
  const offset = Number(qs.offset) || 0;
  const path = buildPath("/admin/knowledge/sources", {
    status: qs.status || undefined,
    domain: qs.domain || undefined,
    q: qs.q || undefined,
    uploaded_by: qs.mine ? me?.user_id : undefined,
    page: Math.floor(offset / LIMIT) + 1,
    page_size: LIMIT,
  });
  const { data, error, loading, reload } = useApi<Page<KSource>>(path);
  const items = data?.items ?? [];
  const filtered = !!(qs.status || qs.domain || qs.q || qs.mine);

  return (
    <>
      <PageHeader
        title="Ядро знаний"
        subtitle="Источники базы знаний: права, обработка и влияние на поиск"
        actions={
          <>
            {canUpload(me?.roles) && (
              <Link to="/knowledge/upload" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-accent-strong px-4 text-sm font-medium text-white hover:bg-accent-strong-hover active:bg-accent-strong-active">
                <Plus className="h-4 w-4" /> Добавить источник
              </Link>
            )}
            <Button onClick={reload} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить
            </Button>
          </>
        }
      />
      <KnowledgeTabs />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput value={qs.q} onChange={(q) => set({ q })} placeholder="Название, автор или ID реестра" className="w-full sm:w-80" />
        <select aria-label="Статус" className={`${selectCls} w-full sm:w-auto`} value={qs.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="">Все статусы</option>
          {(Object.keys(SOURCE_STATUS) as KSourceStatus[]).map((k) => (
            <option key={k} value={k}>
              {SOURCE_STATUS[k][0]}
            </option>
          ))}
        </select>
        <select aria-label="Домен" className={`${selectCls} w-full sm:w-auto`} value={qs.domain} onChange={(e) => set({ domain: e.target.value })}>
          <option value="">Все домены</option>
          {DOMAINS.map((d) => (
            <option key={d} value={d}>
              {DOMAIN[d]}
            </option>
          ))}
        </select>
        <label className="inline-flex h-10 items-center gap-2 rounded-xl px-1 text-sm text-ink-2">
          <input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={!!qs.mine} onChange={(e) => set({ mine: e.target.checked ? "1" : "" })} />
          Загруженные мной
        </label>
        {filtered && (
          <Button variant="ghost" size="sm" onClick={() => set({ status: "", domain: "", q: "", mine: "" })}>
            Сбросить фильтры
          </Button>
        )}
      </div>

      {error && !data ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : !data ? (
        <Spinner />
      ) : items.length === 0 ? (
        <Empty>{filtered ? "По этим условиям источников нет" : "Источников пока нет"}</Empty>
      ) : (
        <Card bodyClassName="p-0">
          <div className="hidden md:block">
            <Table head={["Источник", "Домен", "Статус", "Чанков", "Новизна", "Права", "Загрузил", "Добавлен"]} minWidth={1060}>
              {items.map((s) => (
                <tr key={s.id} className="cursor-pointer hover:bg-panel" onClick={() => navigate(`/knowledge/sources/${s.id}`)}>
                  <td className={`${td} max-w-[340px]`}>
                    <Title s={s} />
                  </td>
                  <td className={`${td} max-w-[170px] break-words text-ink-2`}>{domainLabel(s.domain)}</td>
                  <td className={td}>
                    <SourceStatusBadge status={s.status} />
                    <Progress s={s} />
                  </td>
                  <td className={`${td} tabular text-right`}>{fmtNum(s.chunks_total)}</td>
                  <td className={`${td} tabular text-right ${s.novelty != null && s.novelty < 0.15 ? "text-warning" : ""}`}>{pct(s.novelty)}</td>
                  <td className={`${td} max-w-[180px] break-words text-ink-2`}>{RIGHTS[s.rights_basis] ?? s.rights_basis}</td>
                  <td className={`${td} max-w-[180px] break-words text-ink-2`}>{personLabel(s.uploaded_by)}</td>
                  <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDate(s.created_at)}</td>
                </tr>
              ))}
            </Table>
          </div>
          <ul className="divide-y divide-line md:hidden">
            {items.map((s) => (
              <li key={s.id} className="px-4 py-3">
                <Title s={s} />
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <SourceStatusBadge status={s.status} />
                  <span className="text-xs text-muted">{domainLabel(s.domain)}</span>
                </div>
                <Progress s={s} />
                <div className="tabular mt-1 text-xs text-muted">
                  Чанков: {fmtNum(s.chunks_total)} · Новизна: {pct(s.novelty)} · {fmtDate(s.created_at)}
                </div>
              </li>
            ))}
          </ul>
          {(data.total ?? 0) > LIMIT && (
            <div className="border-t border-line px-4 py-3">
              <Pagination total={data.total ?? 0} limit={LIMIT} offset={offset} onChange={(o) => set({ offset: String(o) })} />
            </div>
          )}
        </Card>
      )}
    </>
  );
}
