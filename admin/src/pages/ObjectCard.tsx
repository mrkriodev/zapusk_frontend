import { lazy, Suspense, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Bot, Download, User } from "lucide-react";
import { apiPath, downloadFile } from "../api";
import { useApi } from "../useApi";
import type { ConversationDetail, Version } from "../types";
import type { AgentReview as AgentReviewData } from "../runners";
import { fmtDateTime, fmtDuration, shortId } from "../format";
import BackLink from "../components/BackLink";
import DataView from "../components/DataView";
import { Badge, Button, Card, Empty, ErrorBox, FemStatusBadge, PageHeader, Spinner, StatusBadge, Table, td } from "../components/ui";

const StlPreview = lazy(() => import("../components/StlPreview"));
// T147: замечания lab_engineer — отдельный чанк, грузится только если они есть
const AgentReview = lazy(() => import("./agents/runners/AgentReview"));

function Messages({ items, onVersion }: { items: ConversationDetail["messages"]; onVersion: (v: number) => void }) {
  if (!items.length) return <Empty>Сообщений нет</Empty>;
  return (
    <ol className="space-y-3">
      {items.map((m) => {
        const user = m.role === "user";
        return (
          <li key={m.id} className={`flex gap-2.5 ${user ? "flex-row-reverse" : ""}`}>
            <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${user ? "bg-panel-3 text-ink-2" : "bg-accent-soft text-accent-text"}`} title={user ? "Пользователь" : m.role === "assistant" ? "Ассистент" : m.role}>
              {user ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
            </span>
            <div className={`min-w-0 max-w-[85%] rounded-2xl px-3.5 py-2.5 ${user ? "bg-panel-2" : "border border-line bg-card"}`}>
              <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">{m.content}</div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                <span className="tabular">{fmtDateTime(m.created_at)}</span>
                {m.cad_version !== null && m.cad_version !== undefined && (
                  <button type="button" onClick={() => onVersion(m.cad_version as number)} className="rounded-full bg-accent-soft px-2 py-px font-medium text-accent-text hover:underline">
                    CAD v{m.cad_version}
                  </button>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const withoutReview = (r: unknown) => Object.fromEntries(Object.entries(r as Record<string, unknown>).filter(([k]) => k !== "agent_review"));

function VersionPanel({ v, title }: { v: Version; title: string }) {
  const [busy, setBusy] = useState<"stl" | "step" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const stl = v.stl_url ? apiPath(v.stl_url) : null;
  const review = (v.generation_report as { agent_review?: AgentReviewData } | null)?.agent_review;
  const step = v.step_url ? apiPath(v.step_url) : null;
  const safe = (title || "model").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 60);

  const download = async (kind: "stl" | "step", path: string) => {
    setBusy(kind);
    setError(null);
    try {
      await downloadFile(path, `${safe}_v${v.version}.${kind}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      {stl ? (
        <Suspense fallback={<Spinner label="Загрузка просмотрщика…" />}>
          <StlPreview path={`${stl}${stl.includes("?") ? "&" : "?"}purpose=preview`} label={`3D-просмотр модели v${v.version}`} />
        </Suspense>
      ) : (
        <div className="rounded-xl border border-dashed border-line-strong px-4 py-10 text-center text-sm text-muted">Для этой версии нет STL-файла</div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" size="sm" disabled={!stl || busy !== null} onClick={() => stl && download("stl", stl)}>
          <Download className="h-4 w-4" /> {busy === "stl" ? "Скачивание…" : "Скачать STL"}
        </Button>
        <Button size="sm" disabled={!step || busy !== null} onClick={() => step && download("step", step)}>
          <Download className="h-4 w-4" /> {busy === "step" ? "Скачивание…" : "Скачать STEP"}
        </Button>
        <span className="text-xs text-muted">Создана {fmtDateTime(v.created_at)} · скачивание пишется в журнал</span>
      </div>
      {error && <ErrorBox error={error} />}
      <div>
        <h3 className="mb-2 text-sm font-semibold text-ink">Параметры</h3>
        <DataView data={v.params} empty="Параметры не сохранены" />
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold text-ink">Отчёт генерации</h3>
        {review && <div className="mb-3"><Suspense fallback={null}><AgentReview review={review} /></Suspense></div>}
        <DataView data={review ? withoutReview(v.generation_report) : v.generation_report} empty="Отчёта нет" />
      </div>
    </div>
  );
}

export default function ObjectCard() {
  const { id = "" } = useParams();
  const { data: c, error, loading, reload } = useApi<ConversationDetail>(`/admin/conversations/${encodeURIComponent(id)}`);
  const [picked, setPicked] = useState<number | null>(null);

  if (error && !c) return (<><BackLink to="/objects" label="Объекты" /><ErrorBox error={error} onRetry={reload} /></>);
  if (!c) return loading ? <Spinner /> : null;

  const versions = [...c.versions].sort((a, b) => b.version - a.version);
  const current = versions.find((v) => v.version === picked) ?? versions[0];
  const title = c.title || "Без названия";

  return (
    <>
      <PageHeader
        back={<BackLink to="/objects" label="Объекты" />}
        title={title}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              Владелец:{" "}
              {c.owner_email ? (
                <Link to={`/users/${c.owner}`} className="text-accent-text hover:underline">
                  {c.owner_email}
                </Link>
              ) : (
                <>аноним · <span className="font-mono text-xs">{shortId(c.owner)}</span></>
              )}
            </span>
            <span className="font-mono text-xs">ID {c.id}</span>
          </span>
        }
      />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Card
          title="Модель"
          actions={
            versions.length > 0 && (
              <div className="flex flex-wrap gap-1" role="tablist" aria-label="Версии">
                {versions.map((v) => (
                  <button
                    key={v.version}
                    role="tab"
                    aria-selected={v.version === current?.version}
                    type="button"
                    onClick={() => setPicked(v.version)}
                    className={`h-7 rounded-full px-2.5 text-xs font-medium transition-colors ${v.version === current?.version ? "bg-ink text-surface" : "bg-panel-2 text-ink-2 hover:bg-panel-3"}`}
                  >
                    v{v.version}
                  </button>
                ))}
              </div>
            )
          }
        >
          {current ? <VersionPanel key={current.version} v={current} title={title} /> : <Empty>Версий модели пока нет</Empty>}
        </Card>
        <Card title={`Диалог (${c.messages.length})`} bodyClassName="thin-scroll max-h-[1100px] overflow-y-auto p-4 sm:p-5">
          <Messages items={c.messages} onVersion={setPicked} />
        </Card>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card title={`Задания (${c.jobs.length})`} bodyClassName="">
          {c.jobs.length ? (
            <Table head={["Тип", "Статус", "Создано", "Ожидание", "Выполнение"]} minWidth={520}>
              {c.jobs.map((j) => (
                <tr key={j.id}>
                  <td className={`${td} font-mono text-xs`}>{j.kind}</td>
                  <td className={td}>
                    <StatusBadge status={j.status} />
                    {j.error && <div className="mt-1 max-w-[260px] break-words text-xs text-danger">{j.error}</div>}
                  </td>
                  <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(j.created_at)}</td>
                  <td className={`${td} tabular`}>{fmtDuration(j.wait_s)}</td>
                  <td className={`${td} tabular`}>{fmtDuration(j.run_s)}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty>Заданий нет</Empty>
          )}
        </Card>
        <Card title={`FEM-расчёты (${c.fem_runs.length})`} bodyClassName="">
          {c.fem_runs.length ? (
            <Table head={["Расчёт", "Версия", "Статус", "Создан"]} minWidth={460}>
              {c.fem_runs.map((f) => (
                <tr key={f.id}>
                  <td className={`${td} whitespace-nowrap font-mono text-xs`} title={f.id}>{shortId(f.id)}</td>
                  <td className={td}>
                    <Badge>v{f.version}</Badge>
                  </td>
                  <td className={td}>
                    <FemStatusBadge status={f.status} />
                    {f.error && <div className="mt-1 max-w-[260px] break-words text-xs text-danger">{f.error}</div>}
                  </td>
                  <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(f.created_at)}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty>Расчётов нет</Empty>
          )}
        </Card>
      </div>
    </>
  );
}
