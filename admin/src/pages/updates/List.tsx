import { useState } from "react";
import { Link } from "react-router-dom";
import { GitPullRequest, Plus, RefreshCw } from "lucide-react";
import { ApiError, api, buildPath } from "../../api";
import { useApi } from "../../useApi";
import { useQueryState } from "../../useQueryState";
import { useSession } from "../../session";
import { fmtDate } from "../../format";
import { AREAS, AUDIENCE, KIND, STATUS, canCreate, mediaPath, type ImportResult, type PlatformUpdate, type UpdateKind, type UpdateList, type UpdateStatus } from "../../updates";
import SearchInput from "../../components/SearchInput";
import { selectCls } from "../../components/selectCls";
import { Button, Empty, ErrorBox, PageHeader, Pagination, Spinner } from "../../components/ui";
import { AgentMark, BlobImg, KindBadge, UpdatesTabs, UpdateStatusBadge } from "./common";

const PAGE = 20;
const PERIODS: [string, string][] = [["", "За всё время"], ["7", "7 дней"], ["30", "30 дней"], ["90", "90 дней"], ["365", "Год"]];
const dayKey = (u: PlatformUpdate) => (u.released_at ?? u.created_at).slice(0, 10);
const longDate = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", year: "numeric" });

function UpdateCard({ u }: { u: PlatformUpdate }) {
  const preview = u.preview ?? [...(u.media ?? [])].sort((a, b) => a.sort - b.sort)[0];
  return (
    <li>
      <Link to={`/updates/${u.id}`} data-testid="update-card" className="flex flex-col-reverse gap-3 rounded-2xl border border-line bg-card p-4 transition-colors hover:bg-panel sm:flex-row sm:p-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
            <span className="tabular">{fmtDate(u.released_at ?? u.created_at)}</span>
            <KindBadge kind={u.kind} />
            {u.status !== "published" && <UpdateStatusBadge status={u.status} />}
            {u.version && <span className="tabular">· {u.version}</span>}
          </div>
          <h3 className="mt-1.5 break-words text-base font-semibold text-ink">{u.title}</h3>
          {u.summary && <p className="mt-1 break-words text-sm text-ink-2">{u.summary}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {u.areas.map((a) => <span key={a} className="rounded-full bg-panel-2 px-2 py-0.5 text-xs text-ink-2">{a}</span>)}
            {u.tasks.map((t) => <span key={t} className="tabular rounded-full px-1.5 py-0.5 font-mono text-xs text-accent-text ring-1 ring-accent/30">{t}</span>)}
            {u.author_agent && <AgentMark name={u.author_agent} />}
          </div>
        </div>
        {preview && (
          <BlobImg path={mediaPath(u.id, preview, true)} alt={preview.caption} className="aspect-[16/10] w-full shrink-0 rounded-xl bg-panel object-cover ring-1 ring-line sm:w-44" />
        )}
      </Link>
    </li>
  );
}

function Group({ title, items }: { title: string; items: PlatformUpdate[] }) {
  return (
    <section className="mt-5 first:mt-0">
      <h2 className="mb-2 text-sm font-semibold text-ink-2">{title}</h2>
      <ul className="space-y-3">{items.map((u) => <UpdateCard key={u.id} u={u} />)}</ul>
    </section>
  );
}

/** Группировка опубликованных: по дню выпуска или по версии (порядок сервера сохраняется) */
function grouped(items: PlatformUpdate[], by: "day" | "version") {
  const groups: { key: string; title: string; items: PlatformUpdate[] }[] = [];
  for (const u of items) {
    const key = by === "version" ? u.version || "" : dayKey(u);
    let g = groups.find((x) => x.key === key);
    if (!g) {
      const title = by === "version" ? (key ? `Версия ${key}` : "Без версии") : longDate.format(new Date(key));
      g = { key, title, items: [] };
      groups.push(g);
    }
    g.items.push(u);
  }
  return groups;
}

/** Дата начала периода «последние N дней» в виде YYYY-MM-DD */
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

export default function UpdatesList() {
  const [qs, set] = useQueryState(["period", "kind", "area", "audience", "status", "q", "group", "offset"] as const);
  const { me } = useSession();
  const offset = Number(qs.offset) || 0;
  const q = qs.q.trim();
  // «T142» или «142» в поиске — ещё и фильтр по номеру задачи (сервер ищет T### и в tasks)
  const task = /^T?\d{2,4}$/i.test(q) ? q.toUpperCase().replace(/^(\d)/, "T$1") : undefined;
  const from = qs.period ? daysAgo(Number(qs.period)) : undefined;
  const path = buildPath("/admin/updates", {
    period_from: from,
    kind: qs.kind || undefined,
    area: qs.area || undefined,
    audience: qs.audience || undefined,
    status: qs.status || undefined,
    q: task ? undefined : q || undefined,
    task,
    page: Math.floor(offset / PAGE) + 1,
    page_size: PAGE,
  });
  const { data, error, loading, reload } = useApi<UpdateList>(path);
  const [notice, setNotice] = useState<{ text: string; tone: "ok" | "warn" | "error" } | null>(null);
  const [importing, setImporting] = useState(false);

  const runImport = async () => {
    setImporting(true);
    setNotice(null);
    try {
      const r = await api<ImportResult>("/admin/updates/import-prs", { method: "POST" });
      const parts = [`новых черновиков: ${r.created}`];
      if (r.merged) parts.push(`PR добавлено в черновики той же задачи: ${r.merged}`);
      if (r.released) parts.push(`отмечено выпущенными в prod: ${r.released}`);
      if (r.skipped) parts.push(`уже учтено: ${r.skipped}`);
      const errs = r.errors?.length ? ` Ошибки: ${r.errors.join("; ")}` : "";
      setNotice({ text: `${r.created || r.merged || r.released ? "Импорт выполнен" : "Новых PR нет"}: ${parts.join(", ")}.${errs}`, tone: errs ? "warn" : "ok" });
      reload();
    } catch (e) {
      const err = e instanceof ApiError ? e : null;
      const text =
        err?.status === 503
          ? "Импорт PR сейчас недоступен: на сервере не настроен доступ к GitHub (токен только на чтение). Черновики можно создать вручную кнопкой «Новое обновление»; импорт заработает, когда токен добавят."
          : err?.message || "Не удалось выполнить импорт PR";
      setNotice({ text, tone: "error" });
    } finally {
      setImporting(false);
    }
  };

  const items = data?.items ?? [];
  const drafts = items.filter((u) => u.status === "draft" || u.status === "review");
  const rest = items.filter((u) => u.status !== "draft" && u.status !== "review");
  const by = qs.group === "version" ? "version" : "day";
  const filtered = !!(qs.period || qs.kind || qs.area || qs.audience || qs.status || q);
  const creator = canCreate(me);

  return (
    <>
      <PageHeader
        title="Обновления платформы"
        subtitle="Журнал изменений функционала: что изменилось, зачем, как пользоваться и где видно."
        actions={
          <>
            <Button onClick={reload} disabled={loading} aria-label="Обновить">
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
            {creator && (
              <Button onClick={() => void runImport()} disabled={importing}>
                <GitPullRequest className="h-4 w-4" /> {importing ? "Импорт…" : "Черновики из PR"}
              </Button>
            )}
            {creator && (
              <Link to="/updates/new" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-accent-strong px-4 text-sm font-medium text-white hover:bg-accent-strong-hover">
                <Plus className="h-4 w-4" /> Новое обновление
              </Link>
            )}
          </>
        }
      />
      <UpdatesTabs />

      {notice && (
        <div role={notice.tone === "error" ? "alert" : "status"} data-testid="import-notice" className={`mb-4 rounded-xl border px-4 py-3 text-sm ${notice.tone === "error" ? "border-danger/30 bg-danger-soft text-danger" : notice.tone === "warn" ? "border-warning/30 bg-warning-soft text-warning" : "border-success/30 bg-success-soft text-success"}`}>
          {notice.text}
        </div>
      )}

      <div className="mb-4 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <SearchInput value={qs.q} onChange={(v) => set({ q: v })} placeholder="Текст или номер задачи (T142)" className="w-full sm:w-72" />
        <select aria-label="Период" className={selectCls} value={qs.period} onChange={(e) => set({ period: e.target.value })}>
          {PERIODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select aria-label="Вид" className={selectCls} value={qs.kind} onChange={(e) => set({ kind: e.target.value })}>
          <option value="">Все виды</option>
          {(Object.keys(KIND) as UpdateKind[]).map((k) => <option key={k} value={k}>{KIND[k][0]}</option>)}
        </select>
        <select aria-label="Раздел" className={selectCls} value={qs.area} onChange={(e) => set({ area: e.target.value })}>
          <option value="">Все разделы</option>
          {AREAS.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select aria-label="Аудитория" className={selectCls} value={qs.audience} onChange={(e) => set({ audience: e.target.value })}>
          <option value="">Любая аудитория</option>
          {Object.entries(AUDIENCE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select aria-label="Статус" className={selectCls} value={qs.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="">Все статусы</option>
          {(Object.keys(STATUS) as UpdateStatus[]).map((s) => <option key={s} value={s}>{STATUS[s][0]}</option>)}
        </select>
        <div role="group" aria-label="Группировка" className="inline-flex w-fit rounded-full bg-panel-2 p-1">
          {([["day", "По дням"], ["version", "По версиям"]] as const).map(([v, l]) => (
            <button key={v} type="button" aria-pressed={by === v} onClick={() => set({ group: v === "day" ? "" : v, offset: qs.offset })} className={`h-8 rounded-full px-3 text-sm font-medium ${by === v ? "bg-card text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}>
              {l}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="mb-4"><ErrorBox error={error} onRetry={reload} /></div>}
      {!data && loading && <Spinner />}
      {data && (
        <>
          {items.length === 0 ? (
            <div className="rounded-2xl border border-line bg-card"><Empty>{filtered ? "Обновлений не найдено" : "Записей пока нет"}</Empty></div>
          ) : (
            <>
              {drafts.length > 0 && <Group title="Черновики и на проверке" items={drafts} />}
              {grouped(rest, by).map((g) => <Group key={g.key} title={g.title} items={g.items} />)}
            </>
          )}
          <div className="mt-4 overflow-hidden rounded-2xl border border-line bg-card empty:hidden">
            <Pagination total={data.total} limit={PAGE} offset={offset} onChange={(o) => set({ offset: String(o || "") })} />
          </div>
        </>
      )}
    </>
  );
}
