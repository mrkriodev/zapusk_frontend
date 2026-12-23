import { useEffect, useState, type ReactNode } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { AlertTriangle, Layers, Pencil, Power, PowerOff, RefreshCw } from "lucide-react";
import { api, ApiError } from "../../api";
import { useApi } from "../../useApi";
import { useSession } from "../../session";
import { fmtDate, fmtDateTime, fmtNum } from "../../format";
import {
  canToggle,
  canUpload,
  deltaPp,
  DOMAIN,
  DOMAINS,
  domainLabel,
  flag,
  fmtBytes,
  fmtPp,
  isLive,
  JOB_KIND,
  LANGUAGE,
  metric,
  ocrReason,
  pct,
  pctInt,
  personLabel,
  ppTone,
  RIGHTS,
  RIGHTS_FORM,
  useJobPoll,
  type KDomain,
  type KImpact,
  type KJob,
  type KRights,
  type KSourceDetail,
  type KSourceImpact,
} from "../../knowledge";
import BackLink from "../../components/BackLink";
import ReasonModal from "../../components/ReasonModal";
import { selectCls } from "../../components/selectCls";
import { Badge, Button, Card, Empty, ErrorBox, Field, inputCls, KV, Modal, PageHeader, Spinner, Table, td } from "../../components/ui";
import { BarList, JobStatusBadge, KnowledgeTabs, LineChart, SourceStatusBadge, Tile } from "./common";
import JobPanel, { NoveltyNote } from "./JobPanel";
import { CollectSourceBlock } from "./Collect";
import { addedByLabel } from "../../collect";

type Tab = "info" | "jobs" | "impact";
const TABS: [Tab, string][] = [
  ["info", "Сведения и права"],
  ["jobs", "Обработка"],
  ["impact", "Влияние"],
];

function Section({ title, children, hint }: { title: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <section>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function rankLabel(r: number | null | undefined, k: number) {
  if (r == null) return <span className="text-muted">не в топ-{k}</span>;
  return <span className="tabular font-medium text-ink">{r}-е место</span>;
}

function UsageChart({ id }: { id: string }) {
  const [period, setPeriod] = useState("30d");
  const { data, error, loading, reload } = useApi<KSourceImpact>(`/admin/knowledge/impact/sources/${id}?period=${period}`);
  const total = data?.totals?.retrievals ?? data?.days.reduce((s, p) => s + p.retrievals, 0) ?? 0;
  const avgRank = data?.totals?.avg_rank ?? null;
  const share = data?.totals?.share_answers ?? null;
  return (
    <Section title="Использование" hint="Сколько раз фрагменты источника попадали в выдачу поиска">
      <div className="mb-3 flex flex-wrap gap-1" role="group" aria-label="Период">
        {["7d", "30d", "90d"].map((p) => (
          <Button key={p} size="sm" variant={p === period ? "primary" : "secondary"} aria-pressed={p === period} onClick={() => setPeriod(p)}>
            {p.replace("d", " дн.")}
          </Button>
        ))}
      </div>
      {error ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : !data ? (
        loading ? <Spinner /> : null
      ) : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Tile label="Обращений за период" value={fmtNum(total)} />
            <Tile label="Средний ранг" value={avgRank != null ? avgRank.toLocaleString("ru-RU", { maximumFractionDigits: 1 }) : "—"} />
            <Tile label="Доля ответов с источником" value={pct(share)} hint="среди ответов, где он был в выдаче" />
          </div>
          {data.days.length ? <LineChart label="Обращения к источнику по дням" zeroBase data={data.days.map((p) => ({ day: p.day, value: p.retrievals }))} /> : <Empty>Пока нет обращений</Empty>}
        </>
      )}
    </Section>
  );
}

function ImpactTab({ s, impact }: { s: KSourceDetail; impact: KImpact | null | undefined }) {
  if (!impact) return <Empty>{s.status === "active" ? "Влияние ещё считается" : "Влияние появится после активации источника"}</Empty>;
  const v = impact.volume;
  const q = impact.quality;
  const k = q?.top_k ?? 5;
  const dh = q?.delta?.hit_at_k != null ? q.delta.hit_at_k * 100 : deltaPp(q?.after?.hit_at_k, q?.before?.hit_at_k);
  const dm = q?.delta?.mrr != null ? q.delta.mrr * 100 : deltaPp(q?.after?.mrr, q?.before?.mrr);
  const doms = Object.entries(q?.by_domain ?? {}) as [KDomain, { before?: { hit_at_k?: number | null; mrr?: number | null } | null; after?: { hit_at_k?: number | null; mrr?: number | null } | null }][];
  const probes = impact.probes ?? [];
  const hitProbes = probes.filter((p) => p.after_hit ?? p.after_rank != null).length;
  const nov = impact.novelty?.value ?? null;
  const novWarn = impact.novelty?.warning ?? (nov != null && nov < 0.15);
  return (
    <div className="space-y-7">
      <Section title="Объём">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="Чанков" value={fmtNum(v?.chunks_total ?? s.chunks_total)} />
          <Tile label="Доля в ядре" value={pct(v?.share_core, 2)} />
          <Tile label="С формулами" value={fmtNum(v?.latex_chunks ?? s.latex_chunks)} hint={v?.chunks_total ? `${pct((v.latex_chunks ?? 0) / v.chunks_total)} чанков` : undefined} />
          <Tile label="Страниц" value={fmtNum(v?.pages ?? s.pages)} />
        </div>
        {v?.by_domain?.length ? (
          <div className="mt-4">
            <BarList
              items={v.by_domain.map((d) => ({
                label: domainLabel(d.domain),
                value: d.chunks,
                hint: d.share_collection != null ? `· ${pct(d.share_collection, 2)} коллекции` : undefined,
              }))}
            />
          </div>
        ) : null}
      </Section>

      <Section title="Новизна" hint="Доля фрагментов, у которых нет близких аналогов в ядре">
        <div className={`rounded-xl border px-4 py-3 ${novWarn ? "border-warning/40 bg-warning-soft" : "border-line bg-panel"}`}>
          <div className="tabular text-2xl font-semibold text-ink">{pct(nov)}</div>
          {novWarn && <NoveltyNote novelty={nov} warn message={impact.novelty?.message} />}
        </div>
      </Section>

      <Section title="Качество поиска" hint={`Набор контрольных запросов${q?.queries ? ` (${fmtNum(q.queries)})` : ""}, топ-${k}: до и после загрузки источника`}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label={`hit@${k} до → после`} value={`${metric(q?.before?.hit_at_k)} → ${metric(q?.after?.hit_at_k)}`} />
          <Tile label="Изменение hit@k" value={<span className={ppTone(dh)}>{fmtPp(dh)}</span>} />
          <Tile label="MRR до → после" value={`${metric(q?.before?.mrr)} → ${metric(q?.after?.mrr)}`} />
          <Tile label="Запросов с этим источником" value={fmtNum(q?.source_hits)} hint={q?.queries ? `из ${fmtNum(q.queries)} в топ-${k}` : undefined} />
        </div>
        <p className="mt-2 text-sm">
          Изменение MRR: <span className={`tabular font-medium ${ppTone(dm)}`}>{fmtPp(dm)}</span>
        </p>
        {doms.length > 0 && (
          <div className="mt-4 overflow-hidden rounded-xl border border-line">
            <Table head={["Домен", `hit@${k} до`, "после", "Δ", "MRR до", "после", "Δ"]} minWidth={640}>
              {doms.map(([d, m]) => {
                const a = deltaPp(m.after?.hit_at_k, m.before?.hit_at_k);
                const b = deltaPp(m.after?.mrr, m.before?.mrr);
                return (
                  <tr key={d}>
                    <td className={`${td} break-words`}>{domainLabel(d)}</td>
                    <td className={`${td} tabular`}>{metric(m.before?.hit_at_k)}</td>
                    <td className={`${td} tabular`}>{metric(m.after?.hit_at_k)}</td>
                    <td className={`${td} tabular whitespace-nowrap ${ppTone(a)}`}>{fmtPp(a)}</td>
                    <td className={`${td} tabular`}>{metric(m.before?.mrr)}</td>
                    <td className={`${td} tabular`}>{metric(m.after?.mrr)}</td>
                    <td className={`${td} tabular whitespace-nowrap ${ppTone(b)}`}>{fmtPp(b)}</td>
                  </tr>
                );
              })}
            </Table>
          </div>
        )}
      </Section>

      <Section title="Контрольные запросы источника" hint={probes.length ? `Источник в топ-${k} по ${hitProbes} из ${probes.length}` : "Добавьте 1–10 вопросов в «Сведения и права», чтобы проверять попадание источника в выдачу"}>
        {probes.length > 0 && (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {probes.map((p) => (
              <li key={p.query} className="flex flex-col gap-1 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <span className="min-w-0 break-words text-sm text-ink">{p.query}</span>
                <span className="shrink-0 text-sm">
                  <span className="text-muted">до: </span>
                  {rankLabel(p.before_rank, k)}
                  <span className="text-muted"> · после: </span>
                  {rankLabel(p.after_rank, k)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {s.status === "active" || s.status === "disabled" ? <UsageChart id={s.id} /> : null}
    </div>
  );
}

function JobsTab({ s, onChanged }: { s: KSourceDetail; onChanged: () => void }) {
  const jobs = s.jobs ?? [];
  const live = jobs.find((j) => isLive(j)) ?? null;
  const [focus, setFocus] = useState<string | null>(live?.id ?? jobs[0]?.id ?? null);
  const initial = jobs.find((j) => j.id === focus) ?? null;
  const { job, setJob } = useJobPoll(focus, initial);
  const wasLive = isLive(initial);
  useEffect(() => {
    if (wasLive && job && !isLive(job)) onChanged();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.status]);
  if (!jobs.length) return <Empty>Заданий по источнику ещё не было</Empty>;
  return (
    <div className="space-y-5">
      {job && (
        <JobPanel
          job={job}
          ext={s.file_ext}
          onChange={(j: KJob) => {
            setJob(j);
            setFocus(j.id);
            onChanged();
          }}
        />
      )}
      <div className="overflow-hidden rounded-xl border border-line">
        <Table head={["Задание", "Статус", "Прогресс", "Попытка", "Создано", "Завершено"]} minWidth={640}>
          {jobs.map((j) => (
            <tr key={j.id} className={`cursor-pointer hover:bg-panel ${j.id === focus ? "bg-accent-soft/60" : ""}`} onClick={() => setFocus(j.id)}>
              <td className={td}>{JOB_KIND[j.kind] ?? j.kind}</td>
              <td className={td}>
                <JobStatusBadge status={j.status} />
              </td>
              <td className={`${td} tabular`}>{pctInt(j.progress)} %</td>
              <td className={`${td} tabular`}>{j.attempts ?? 1}</td>
              <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(j.created_at)}</td>
              <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(j.finished_at)}</td>
            </tr>
          ))}
        </Table>
      </div>
    </div>
  );
}

type Edit = { title: string; authors: string; year: string; domain: KDomain; rights_basis: KRights; rights_note: string; license_url: string; registry_id: string; visibility: "public" | "internal"; probes: string };

function EditModal({ s, onClose, onSaved }: { s: KSourceDetail; onClose: () => void; onSaved: (reindexSuggested: boolean) => void }) {
  const [f, setF] = useState<Edit>({
    title: s.title,
    authors: s.authors ?? "",
    year: s.year ? String(s.year) : "",
    domain: s.domain,
    rights_basis: s.rights_basis,
    rights_note: s.rights_note ?? "",
    license_url: s.license_url ?? "",
    registry_id: s.registry_id ?? "",
    visibility: s.visibility,
    probes: (s.probe_queries ?? []).join("\n"),
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof Edit>(k: K, v: Edit[K]) => setF((x) => ({ ...x, [k]: v }));
  const domainChanged = f.domain !== s.domain;
  const probes = f.probes.split("\n").map((x) => x.trim()).filter(Boolean);
  async function save() {
    if (!f.title.trim()) return setErr("Укажите название");
    if (probes.length > 10) return setErr("Не больше 10 контрольных запросов");
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ source?: KSourceDetail; reindex_suggested?: boolean }>(`/admin/knowledge/sources/${s.id}`, {
        method: "PATCH",
        body: {
          title: f.title.trim(),
          authors: f.authors.trim() || null,
          year: f.year ? Number(f.year) : null,
          domain: f.domain,
          rights_basis: f.rights_basis,
          rights_note: f.rights_note.trim() || null,
          license_url: f.license_url.trim() || null,
          registry_id: f.registry_id.trim() || null,
          visibility: f.visibility,
          probe_queries: probes,
        },
      });
      onClose();
      onSaved(!!r?.reindex_suggested);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : String(e));
      setBusy(false);
    }
  }
  return (
    <Modal
      wide
      title="Сведения об источнике"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Отмена</Button>
          <Button variant="primary" onClick={save} disabled={busy}>
            {busy ? "Сохраняем…" : "Сохранить"}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Название">
            <input className={inputCls} value={f.title} onChange={(e) => set("title", e.target.value)} />
          </Field>
        </div>
        <Field label="Авторы">
          <input className={inputCls} value={f.authors} onChange={(e) => set("authors", e.target.value)} />
        </Field>
        <Field label="Год">
          <input className={inputCls} value={f.year} inputMode="numeric" onChange={(e) => set("year", e.target.value.replace(/\D/g, "").slice(0, 4))} />
        </Field>
        <Field label="Домен">
          <select className={`${selectCls} w-full`} value={f.domain} onChange={(e) => set("domain", e.target.value as KDomain)}>
            {DOMAINS.map((d) => (
              <option key={d} value={d}>
                {DOMAIN[d]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Основание прав">
          <select className={`${selectCls} w-full`} value={f.rights_basis} onChange={(e) => set("rights_basis", e.target.value as KRights)}>
            {(s.rights_basis === "legacy_unverified" ? [...RIGHTS_FORM, "legacy_unverified" as const] : RIGHTS_FORM).map((r) => (
              <option key={r} value={r}>
                {RIGHTS[r]}
              </option>
            ))}
          </select>
        </Field>
        {domainChanged && (
          <p className="rounded-xl border border-warning/40 bg-warning-soft px-3 py-2 text-sm text-ink-2 sm:col-span-2">
            Фрагменты останутся в прежних коллекциях, пока источник не переиндексирован. После сохранения предложим переиндексацию в «{DOMAIN[f.domain]}».
          </p>
        )}
        <Field label="ID в реестре Исследователя">
          <input className={inputCls} value={f.registry_id} onChange={(e) => set("registry_id", e.target.value)} />
        </Field>
        <Field label="Видимость">
          <select className={`${selectCls} w-full`} value={f.visibility} onChange={(e) => set("visibility", e.target.value as Edit["visibility"])}>
            <option value="internal">Внутренний</option>
            <option value="public">Публичный</option>
          </select>
        </Field>
        <div className="sm:col-span-2">
          <Field label="Ссылка на лицензию">
            <input className={inputCls} value={f.license_url} onChange={(e) => set("license_url", e.target.value)} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Комментарий о правах">
            <textarea className={`${inputCls} min-h-[64px] py-2`} value={f.rights_note} onChange={(e) => set("rights_note", e.target.value)} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label={`Контрольные запросы · ${probes.length} из 10`} hint="По одному в строке">
            <textarea className={`${inputCls} min-h-[96px] py-2`} value={f.probes} onChange={(e) => set("probes", e.target.value)} />
          </Field>
        </div>
      </div>
      {err && <p role="alert" className="mt-3 text-sm text-danger">{err}</p>}
    </Modal>
  );
}

export default function SourceCard() {
  const { id = "" } = useParams();
  const { me } = useSession();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find(([t]) => t === params.get("tab"))?.[0] ?? "info") as Tab;
  const { data: s, error, loading, reload } = useApi<KSourceDetail>(`/admin/knowledge/sources/${encodeURIComponent(id)}`);
  const [modal, setModal] = useState<"disable" | "enable" | "edit" | "reindex" | null>(null);
  const [reindexHint, setReindexHint] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actErr, setActErr] = useState<string | null>(null);

  const setTab = (t: Tab) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (t === "info") n.delete("tab");
        else n.set("tab", t);
        return n;
      },
      { replace: true },
    );

  if (error && !s) return <ErrorBox error={error} onRetry={reload} />;
  if (!s) return <Spinner />;

  const own = canToggle(me?.roles, s, me?.user_id);
  const live = (s.jobs ?? []).some(isLive);
  const mayEdit = flag(s.can_edit, own && canUpload(me?.roles));
  const mayDisable = flag(s.can_disable, own && s.status === "active" && !live);
  const mayEnable = flag(s.can_enable, own && s.status === "disabled" && !live);
  const mayReindex = flag(s.can_reindex, own && s.status === "active" && !live);

  async function run(action: "enable" | "reindex") {
    setBusy(true);
    setActErr(null);
    try {
      await api(`/admin/knowledge/sources/${s!.id}/${action}`, { method: "POST" });
      setModal(null);
      reload();
      setTab("jobs");
    } catch (e) {
      setActErr(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        back={<BackLink to="/knowledge/sources" label="Источники" />}
        title={<span className="break-words">{s.title}</span>}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <SourceStatusBadge status={s.status} />
            <Badge tone={s.visibility === "public" ? "accent" : "neutral"}>{s.visibility === "public" ? "Публичный" : "Внутренний"}</Badge>
            <span>{domainLabel(s.domain)}</span>
            {s.registry_id && <span className="tabular">· {s.registry_id}</span>}
          </span>
        }
        actions={
          <>
            {mayEdit && (
              <Button onClick={() => setModal("edit")}>
                <Pencil className="h-4 w-4" /> Изменить
              </Button>
            )}
            {mayReindex && (
              <Button onClick={() => setModal("reindex")}>
                <Layers className="h-4 w-4" /> Переиндексировать
              </Button>
            )}
            {mayDisable && (
              <Button variant="danger" onClick={() => setModal("disable")}>
                <PowerOff className="h-4 w-4" /> Отключить
              </Button>
            )}
            {mayEnable && (
              <Button variant="primary" onClick={() => setModal("enable")}>
                <Power className="h-4 w-4" /> Включить
              </Button>
            )}
            <Button onClick={reload} disabled={loading} aria-label="Обновить">
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </>
        }
      />
      <KnowledgeTabs />
      {s.status === "needs_ocr" && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-ink-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" /> {ocrReason(s.status_message, s.file_ext)}. Файл сохранён, в поиске источник пока не участвует.
        </div>
      )}
      {s.status === "active" && !!s.status_message?.trim() && (
        // zapusk #320: у активного источника сервер пишет, какие страницы не попали в поиск (сканы без
        // распознавания, сбой распознавания, пустые) — показываем как есть, длинный список переносится.
        <div data-testid="source-status-note" className="mb-4 flex items-start gap-2 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-ink-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <span className="min-w-0 break-words">{s.status_message.trim().replace(/\.+$/, "")}.</span>
        </div>
      )}
      {s.rights_basis === "legacy_unverified" && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-ink-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" /> Источник из прежней базы: права не проверены. Укажите основание прав или отключите источник.
        </div>
      )}
      {actErr && <p role="alert" className="mb-4 text-sm text-danger">{actErr}</p>}

      <div role="tablist" aria-label="Разделы карточки" className="mb-4 flex gap-1 border-b border-line">
        {TABS.map(([t, label]) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${tab === t ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"}`}
          >
            {label}
            {t === "jobs" && live && <span aria-hidden className="ml-1.5 inline-block h-2 w-2 rounded-full bg-accent align-middle" />}
          </button>
        ))}
      </div>

      <Card>
        {tab === "info" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Section title="Сведения">
              <KV
                items={[
                  ["Авторы", s.authors || "—"],
                  ["Год", s.year ?? "—"],
                  ["Язык", LANGUAGE[s.language ?? ""] ?? s.language ?? "—"],
                  ["Домен", domainLabel(s.domain)],
                  ["Файл", <span key="f" className="break-all">{s.file_name ?? "—"}</span>],
                  ["Размер", fmtBytes(s.file_size)],
                  ["Страниц", fmtNum(s.pages)],
                  ...(s.last_job?.ocr_pages != null && s.last_job.ocr_pages > 0
                    ? ([["Распознано страниц", <span key="o" className="tabular" data-testid="source-ocr-pages">{fmtNum(s.last_job.ocr_pages)}</span>]] as [string, ReactNode][])
                    : []),
                  ["SHA-256", <span key="h" className="break-all font-mono text-xs">{s.sha256 ?? "—"}</span>],
                  ["Теги", s.tags?.length ? <span key="t" className="flex flex-wrap gap-1">{s.tags.map((t) => <Badge key={t}>{t}</Badge>)}</span> : "—"],
                ]}
              />
            </Section>
            <div className="space-y-6">
              <Section title="Права">
                <KV
                  items={[
                    ["Основание", RIGHTS[s.rights_basis] ?? s.rights_basis],
                    ["Комментарий", <span key="n" className="break-words">{s.rights_note || "—"}</span>],
                    [
                      "Лицензия",
                      s.license_url ? (
                        <a key="l" href={s.license_url} target="_blank" rel="noreferrer" className="break-all text-accent-text hover:underline">
                          {s.license_url}
                        </a>
                      ) : s.collect?.license ? (
                        // T201: у источников «Сбора» ссылки на лицензию может не быть — показываем лицензию из карточки каталога
                        <span key="l" className="[overflow-wrap:anywhere]" data-testid="source-license-collect">
                          {s.collect.license}
                          <span className="block text-xs text-muted">по карточке каталога («Сбор»)</span>
                        </span>
                      ) : (
                        "—"
                      ),
                    ],
                    ["ID в реестре", s.registry_id || "—"],
                    ...(s.source_url
                      ? [[
                          "Скачан по ссылке",
                          <a key="u" href={s.source_url} target="_blank" rel="noreferrer" className="break-all text-accent-text hover:underline">
                            {s.source_url}
                          </a>,
                        ] as [string, ReactNode]]
                      : []),
                    ["Видимость", s.visibility === "public" ? "Публичный — показывается на /statistics" : "Внутренний"],
                  ]}
                />
              </Section>
              <Section title="История">
                <KV
                  items={[
                    ...(s.added_by ? ([["Добавил", <span key="ab" data-testid="source-added-by">{addedByLabel(s.added_by)}</span>]] as [string, ReactNode][]) : []),
                    ["Загрузил", personLabel(s.uploaded_by)],
                    ["Добавлен", fmtDateTime(s.created_at)],
                    ["Активирован", fmtDateTime(s.activated_at)],
                    ...(s.disabled_at ? ([["Отключён", `${fmtDateTime(s.disabled_at)} · ${personLabel(s.disabled_by)}`]] as [string, ReactNode][]) : []),
                    ["Изменён", fmtDate(s.updated_at)],
                  ]}
                />
              </Section>
              {s.collect && (
                <Section title="Сбор" hint="Откуда аналитик взял источник и почему его можно загрузить">
                  <CollectSourceBlock m={s.collect} />
                </Section>
              )}
              <Section title="Контрольные запросы">
                {s.probe_queries?.length ? (
                  <ol className="list-decimal space-y-1 pl-5 text-sm text-ink">
                    {s.probe_queries.map((q) => (
                      <li key={q} className="break-words">
                        {q}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-sm text-muted">Не заданы</p>
                )}
              </Section>
            </div>
          </div>
        )}
        {tab === "jobs" && <JobsTab key={(s.jobs ?? []).map((j) => j.id).join()} s={s} onChanged={reload} />}
        {tab === "impact" && <ImpactTab s={s} impact={s.impact} />}
      </Card>

      {modal === "disable" && (
        <ReasonModal
          title="Отключить источник"
          description="Фрагменты источника будут удалены из всех коллекций поиска. Файл останется — источник можно включить снова."
          confirmLabel="Отключить"
          danger
          onClose={() => setModal(null)}
          onSubmit={async (reason) => {
            await api(`/admin/knowledge/sources/${s.id}/disable`, { method: "POST", body: { reason } });
            reload();
            setTab("jobs");
          }}
        />
      )}
      {(modal === "enable" || modal === "reindex") && (
        <Modal
          title={modal === "enable" ? "Включить источник" : "Переиндексировать источник"}
          onClose={() => setModal(null)}
          footer={
            <>
              <Button onClick={() => setModal(null)}>Отмена</Button>
              <Button variant="primary" onClick={() => run(modal)} disabled={busy}>
                {busy ? "Запускаем…" : modal === "enable" ? "Включить" : "Переиндексировать"}
              </Button>
            </>
          }
        >
          <p className="text-sm text-ink-2">
            {modal === "reindex" && reindexHint ? `Домен изменён на «${domainLabel(s.domain)}». ` : ""}
            Источник будет заново проиндексирован из сохранённого файла: фрагменты перейдут в коллекции текущего домена, качество поиска пересчитается. Это займёт несколько минут.
          </p>
          {actErr && <p role="alert" className="mt-3 text-sm text-danger">{actErr}</p>}
        </Modal>
      )}
      {modal === "edit" && (
        <EditModal
          s={s}
          onClose={() => setModal(null)}
          onSaved={(suggested) => {
            reload();
            setReindexHint(suggested);
            if (suggested) setModal("reindex");
          }}
        />
      )}
    </>
  );
}
