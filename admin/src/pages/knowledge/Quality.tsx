import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ClipboardCheck, PlayCircle, RefreshCw } from "lucide-react";
import { api, ApiError } from "../../api";
import { useApi } from "../../useApi";
import { useSession } from "../../session";
import { fmtDateTime, fmtNum } from "../../format";
import { canEval, canInventory, deltaPp, domainLabel, EVAL_TRIGGER, fmtPp, metric, ppTone, type KDomain, type KEvalRun, type KJob, type KSource, type Page } from "../../knowledge";
import { Button, Card, Empty, ErrorBox, Modal, PageHeader, Spinner, Table, td } from "../../components/ui";
import { KnowledgeTabs, LineChart } from "./common";
import { JobModal } from "./Jobs";

const pickJob = (r: KJob | { job: KJob }) => ("job" in r && r.job ? r.job : (r as KJob));

function Compare({ a, b }: { a: KEvalRun; b: KEvalRun }) {
  // a — более ранний, b — более поздний
  const [older, newer] = new Date(a.created_at) <= new Date(b.created_at) ? [a, b] : [b, a];
  const doms = Array.from(new Set([...Object.keys(older.by_domain ?? {}), ...Object.keys(newer.by_domain ?? {})])) as KDomain[];
  const rows: [string, number | null | undefined, number | null | undefined][] = [
    [`hit@${newer.top_k ?? "k"}`, older.hit_at_k, newer.hit_at_k],
    ["MRR", older.mrr, newer.mrr],
  ];
  return (
    <Card title="Сравнение прогонов">
      <p className="mb-3 text-sm text-ink-2">
        {fmtDateTime(older.created_at)} ({EVAL_TRIGGER[older.trigger]}) → {fmtDateTime(newer.created_at)} ({EVAL_TRIGGER[newer.trigger]})
        {older.dataset_version !== newer.dataset_version && <span className="ml-1 text-warning">· разные версии набора: {older.dataset_version ?? "—"} и {newer.dataset_version ?? "—"}</span>}
      </p>
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {rows.map(([label, x, y]) => {
          const d = deltaPp(y, x);
          return (
            <div key={label} className="rounded-2xl border border-line bg-card px-4 py-3">
              <div className="text-xs text-muted">{label}</div>
              <div className="tabular mt-1 text-lg font-semibold text-ink">
                {metric(x)} → {metric(y)}
              </div>
              <div className={`tabular text-sm ${ppTone(d)}`}>{fmtPp(d)}</div>
            </div>
          );
        })}
        <div className="rounded-2xl border border-line bg-card px-4 py-3">
          <div className="text-xs text-muted">Точек в ядре</div>
          <div className="tabular mt-1 text-lg font-semibold text-ink">
            {fmtNum(older.points_total)} → {fmtNum(newer.points_total)}
          </div>
          {older.points_total != null && newer.points_total != null && (
            <div className="tabular text-sm text-ink-2">
              {newer.points_total - older.points_total >= 0 ? "+" : "−"}
              {fmtNum(Math.abs(newer.points_total - older.points_total))}
            </div>
          )}
        </div>
      </div>
      {doms.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-line">
          <Table head={["Домен", "hit@k", "Δ", "MRR", "Δ"]} minWidth={560}>
            {doms.map((d) => {
              const x = older.by_domain?.[d];
              const y = newer.by_domain?.[d];
              const dh = deltaPp(y?.hit_at_k, x?.hit_at_k);
              const dm = deltaPp(y?.mrr, x?.mrr);
              return (
                <tr key={d}>
                  <td className={`${td} break-words`}>{domainLabel(d)}</td>
                  <td className={`${td} tabular whitespace-nowrap`}>
                    {metric(x?.hit_at_k)} → {metric(y?.hit_at_k)}
                  </td>
                  <td className={`${td} tabular whitespace-nowrap ${ppTone(dh)}`}>{fmtPp(dh)}</td>
                  <td className={`${td} tabular whitespace-nowrap`}>
                    {metric(x?.mrr)} → {metric(y?.mrr)}
                  </td>
                  <td className={`${td} tabular whitespace-nowrap ${ppTone(dm)}`}>{fmtPp(dm)}</td>
                </tr>
              );
            })}
          </Table>
        </div>
      )}
    </Card>
  );
}

export default function Quality() {
  const { me } = useSession();
  const { data, error, loading, reload } = useApi<Page<KEvalRun>>("/admin/knowledge/eval/runs?page_size=200");
  // В прогонах есть только source_id — названия берём из списка источников
  const { data: srcs } = useApi<Page<KSource>>("/admin/knowledge/sources?page_size=200");
  const titleOf = (r: KEvalRun) => r.source_title ?? srcs?.items.find((x) => x.id === r.source_id)?.title ?? null;
  const [sel, setSel] = useState<string[]>([]);
  const [job, setJob] = useState<KJob | null>(null);
  const [confirm, setConfirm] = useState<"eval" | "inventory" | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const runs = useMemo(() => data?.items ?? [], [data]);
  const picked = sel.map((id) => runs.find((r) => r.id === id)).filter((r): r is KEvalRun => !!r);
  const series = useMemo(() => [...runs].sort((a, b) => a.created_at.localeCompare(b.created_at)), [runs]);

  function toggle(id: string) {
    setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s.slice(-1), id]));
  }

  async function start(kind: "eval" | "inventory") {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<KJob | { job: KJob }>(`/admin/knowledge/${kind}`, { method: "POST", body: {} });
      setConfirm(null);
      setJob(pickJob(r));
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Ядро знаний"
        subtitle="Качество поиска по набору контрольных запросов: hit@k и MRR"
        actions={
          <>
            {/* Иконка — первой: на телефоне не остаётся одна во второй строке */}
            <Button onClick={reload} disabled={loading} aria-label="Обновить" title="Обновить" className="w-10 px-0">
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
            {canInventory(me?.roles) && (
              <Button onClick={() => setConfirm("inventory")}>
                <ClipboardCheck className="h-4 w-4" /> Инвентаризация
              </Button>
            )}
            {canEval(me?.roles) && (
              <Button variant="primary" onClick={() => setConfirm("eval")}>
                <PlayCircle className="h-4 w-4" /> Запустить оценку
              </Button>
            )}
          </>
        }
      />
      <KnowledgeTabs />
      {error && !data ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : !data ? (
        <Spinner />
      ) : runs.length === 0 ? (
        <Empty>Прогонов оценки ещё не было</Empty>
      ) : (
        <div className="space-y-5">
          {series.length > 1 && (
            <div className="grid gap-5 lg:grid-cols-2">
              <Card title={`hit@${series[series.length - 1].top_k ?? "k"} по прогонам`}>
                <LineChart label="hit@k по прогонам" zeroBase={false} format={(v) => v.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} data={series.map((r) => ({ day: r.created_at, value: r.hit_at_k }))} height={180} />
              </Card>
              <Card title="MRR по прогонам">
                <LineChart label="MRR по прогонам" zeroBase={false} color="var(--color-success)" format={(v) => v.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} data={series.map((r) => ({ day: r.created_at, value: r.mrr }))} height={180} />
              </Card>
            </div>
          )}
          {picked.length === 2 ? (
            <Compare a={picked[0]} b={picked[1]} />
          ) : (
            <p className="text-sm text-muted">Отметьте два прогона, чтобы сравнить их по доменам{picked.length === 1 ? " — выбран один" : ""}.</p>
          )}
          <Card bodyClassName="p-0" title="Прогоны">
            <div className="hidden md:block">
              <Table head={["", "Когда", "Повод", "Набор", "Запросов", "hit@k", "MRR", "Точек"]} minWidth={860}>
                {runs.map((r) => (
                  <tr key={r.id} className={`cursor-pointer hover:bg-panel ${sel.includes(r.id) ? "bg-accent-soft/60" : ""}`} onClick={() => toggle(r.id)}>
                    <td className={`${td} w-10`}>
                      <input type="checkbox" aria-label="Выбрать для сравнения" className="h-4 w-4" checked={sel.includes(r.id)} onChange={() => toggle(r.id)} onClick={(e) => e.stopPropagation()} />
                    </td>
                    <td className={`${td} tabular whitespace-nowrap`}>{fmtDateTime(r.created_at)}</td>
                    <td className={`${td} max-w-[260px]`}>
                      <div>{EVAL_TRIGGER[r.trigger] ?? r.trigger}</div>
                      {r.source_id && (
                        <Link to={`/knowledge/sources/${r.source_id}?tab=impact`} onClick={(e) => e.stopPropagation()} className="break-words text-xs text-accent-text hover:underline">
                          {titleOf(r) ?? "Источник"}
                        </Link>
                      )}
                    </td>
                    <td className={`${td} tabular text-ink-2`}>{r.dataset_version ?? "—"}</td>
                    <td className={`${td} tabular`}>{fmtNum(r.queries)}</td>
                    <td className={`${td} tabular`}>
                      {metric(r.hit_at_k)} <span className="text-xs text-muted">@{r.top_k}</span>
                    </td>
                    <td className={`${td} tabular`}>{metric(r.mrr)}</td>
                    <td className={`${td} tabular text-ink-2`}>{fmtNum(r.points_total)}</td>
                  </tr>
                ))}
              </Table>
            </div>
            <ul className="divide-y divide-line md:hidden">
              {runs.map((r) => (
                <li key={r.id}>
                  <label className="flex items-start gap-3 px-4 py-3">
                    <input type="checkbox" className="mt-1 h-4 w-4" checked={sel.includes(r.id)} onChange={() => toggle(r.id)} />
                    <span className="min-w-0">
                      <span className="block text-sm text-ink">
                        {fmtDateTime(r.created_at)} · {EVAL_TRIGGER[r.trigger] ?? r.trigger}
                      </span>
                      {titleOf(r) && <span className="block break-words text-xs text-muted">{titleOf(r)}</span>}
                      <span className="tabular block text-sm text-ink-2">
                        hit@{r.top_k}: {metric(r.hit_at_k)} · MRR: {metric(r.mrr)}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
      {confirm && (
        <Modal
          title={confirm === "eval" ? "Запустить оценку" : "Инвентаризация ядра"}
          onClose={() => setConfirm(null)}
          footer={
            <>
              <Button onClick={() => setConfirm(null)}>Отмена</Button>
              <Button variant="primary" onClick={() => start(confirm)} disabled={busy}>
                {busy ? "Запускаем…" : "Запустить"}
              </Button>
            </>
          }
        >
          <p className="text-sm text-ink-2">
            {confirm === "eval"
              ? "Прогон контрольных запросов по всем коллекциям. Результат появится в списке прогонов."
              : "Сверка точек в Qdrant с реестром источников: найдёт источники без записей и записи без точек. Источники прежней базы получат статус «Из прежней базы»."}
          </p>
          {err && <p role="alert" className="mt-3 text-sm text-danger">{err}</p>}
        </Modal>
      )}
      {job && <JobModal job={job} onClose={() => setJob(null)} onChanged={reload} />}
    </>
  );
}
