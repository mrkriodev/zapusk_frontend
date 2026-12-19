import { Suspense, useState } from "react";
import { lazyChunk } from "../../../src/utils/lazyChunk";
import { Link, useParams } from "react-router-dom";
import { Box, Check, Eye, Feather, Hand, History, Lock, RefreshCw, ShieldAlert, Star, Undo2 } from "lucide-react";
import { ApiError, api, apiPath } from "../api";
import { useApi } from "../useApi";
import { useSession } from "../session";
import { canAccess, canDecide, canManageCatalog, canRecheck } from "../roles";
import type { Distribution, ListingDetail, ListingDiff, ModerationReason, ReasonList, Revision, TechSpecs } from "../types";
import { fmtDateTime, shortId } from "../format";
import { categoryLabel, distributionPoints, specRows } from "../modelplace";
import { DECISION_DONE, EXPORT_CLASSES, FIELD_LABEL, LANG_LABEL, LICENSE_LABEL, fmtRub, refreshModerationCounts } from "../moderation";
import BackLink from "../components/BackLink";
import DataView from "../components/DataView";
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Spinner, Table, td } from "../components/ui";
import DecisionPanel from "./moderation/DecisionPanel";
import AutocheckBlock from "./moderation/AutocheckBlock";
import SimilarCompare from "./moderation/SimilarCompare";
import { DueTimer, ListingStatusBadge } from "./Moderation";
import AuthImage from "../components/AuthImage";

const StlPreview = lazyChunk(() => import("../components/StlPreview"));

/** Путь 3D-просмотра: та же ручка, что в «Объектах», с purpose=preview (в журнал — model.view). */
function previewPath(l: ListingDetail) {
  const base = l.preview_url ? apiPath(l.preview_url) : `/admin/conversations/${l.conversation_id}/versions/${l.current.version}/stl`;
  if (/[?&]purpose=/.test(base)) return base;
  return `${base}${base.includes("?") ? "&" : "?"}purpose=preview`;
}

function show(v: unknown, field: string) {
  if (v === null || v === undefined || v === "") return <span className="text-subtle">—</span>;
  if (field === "license") return LICENSE_LABEL[v as keyof typeof LICENSE_LABEL] ?? String(v);
  if (field === "price" || field === "price_rub") return fmtRub(Number(v));
  if (field === "lang") return LANG_LABEL[v as keyof typeof LANG_LABEL] ?? String(v);
  if (field === "version") return `v${v}`;
  if (field === "category") return categoryLabel(String(v));
  if (field === "tags" && Array.isArray(v)) return v.length ? v.map((x) => `#${x}`).join(" ") : <span className="text-subtle">—</span>;
  if (field === "tech_specs" || field === "distribution") {
    const lines = field === "tech_specs" ? specRows(v as TechSpecs).map(([k, x]) => `${k}: ${x}`) : distributionPoints(v as Distribution);
    return lines.length ? <ul className="space-y-0.5">{lines.map((x) => <li key={x} className="break-words">{x}</li>)}</ul> : <span className="text-subtle">—</span>;
  }
  if (typeof v === "object") return <code className="break-all font-mono text-xs">{JSON.stringify(v)}</code>;
  return <span className="whitespace-pre-wrap break-words">{String(v)}</span>;
}

/** Карточка так, как её увидит покупатель в каталоге. */
function BuyerView({ r }: { r: Revision }) {
  return (
    <div className="rounded-2xl bg-panel p-4 ring-1 ring-line">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-lg font-semibold leading-snug tracking-tight text-ink">{r.title}</div>
          <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
            <Badge>{LICENSE_LABEL[r.license] ?? r.license}</Badge>
            <Badge>{LANG_LABEL[r.lang] ?? r.lang}</Badge>
            <Badge>Версия v{r.version}</Badge>
          </div>
        </div>
        <div className="text-right">
          <div className="tabular text-xl font-semibold text-ink">{fmtRub(r.price_rub)}</div>
          <div className="text-xs text-muted">за лицензию</div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
        <Badge tone="accent">{categoryLabel(r.category)}</Badge>
        {(r.tags ?? []).map((t) => <Badge key={t}>#{t}</Badge>)}
        {!r.category && !r.tags?.length && <span className="text-subtle">Категория и теги не указаны</span>}
      </div>
      {r.summary ? (
        <p className="mt-3 break-words text-sm font-medium text-ink">{r.summary}</p>
      ) : (
        <p className="mt-3 text-sm text-subtle">Краткого описания для плитки нет</p>
      )}
      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-2">{r.description || <span className="text-subtle">Описания нет</span>}</p>
      <CatalogFields r={r} />
      {r.params && Object.keys(r.params).length > 0 && (
        <div className="mt-3">
          <div className="mb-1.5 text-xs font-medium text-muted">Параметры модели</div>
          <DataView data={r.params} />
        </div>
      )}
    </div>
  );
}

/** Характеристики и условия распространения — как в карточке каталога */
function CatalogFields({ r }: { r: Revision }) {
  const specs = specRows(r.tech_specs);
  const dist = distributionPoints(r.distribution);
  if (!specs.length && !dist.length && !r.distribution?.notes) return <p className="mt-3 text-sm text-subtle">Характеристики и условия распространения не заполнены</p>;
  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      <div className="min-w-0">
        <div className="mb-1.5 text-xs font-medium text-muted">Характеристики</div>
        {specs.length ? (
          <dl className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card text-sm">
            {specs.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-3 px-3 py-1.5">
                <dt className="text-ink-2">{k}</dt>
                <dd className="tabular break-words text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-subtle">Не заполнены</p>
        )}
      </div>
      <div className="min-w-0">
        <div className="mb-1.5 text-xs font-medium text-muted">Условия распространения</div>
        {dist.length ? (
          <ul className="space-y-1 text-sm text-ink-2">
            {dist.map((p) => (
              <li key={p} className="flex gap-2"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />{p}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-subtle">Не заполнены</p>
        )}
        {r.distribution?.notes && <p className="mt-2 flex gap-2 whitespace-pre-wrap break-words text-sm text-ink-2"><Feather className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />{r.distribution.notes}</p>}
      </div>
    </div>
  );
}

/** Облегчённое превью, которое увидит покупатель до покупки (у каждой ревизии своё) */
function LitePreviewCard({ l, canBuild, onBuilt }: { l: ListingDetail; canBuild: boolean; onBuilt: () => void }) {
  // Превью строится при публикации; пересборка (POST …/preview) — для опубликованной версии.
  // У правки на проверке своего превью ещё нет — показываем опубликованное с пометкой.
  const cur = l.current.lite_preview ?? l.lite_preview ?? null;
  const pub = l.published?.lite_preview ?? null;
  const curReady = cur?.status === "ready" && !!cur.mesh_url;
  const usePub = !curReady && !!pub && !!l.published;
  const p = usePub ? pub : cur;
  const ready = p?.status === "ready" && !!p.mesh_url;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const build = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api(`/admin/modelplace/listings/${encodeURIComponent(l.id)}/preview`, { method: "POST" });
      onBuilt();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const canRebuild = canBuild && !!l.published && (!pub || pub.status === "missing" || pub.status === "failed");
  const buildBtn = canRebuild ? (
    <Button size="sm" disabled={busy} onClick={build}>
      <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} /> {busy ? "Собираем…" : "Собрать превью"}
    </Button>
  ) : null;
  const note = usePub
    ? `Показано превью опубликованной версии v${l.published?.version ?? ""}. Для этой правки оно соберётся автоматически после одобрения.`
    : !l.published && !curReady
      ? "Превью соберётся автоматически после публикации; до этого покупатель модель не видит."
      : null;
  return (
    <Card
      title={<span className="inline-flex items-center gap-1.5"><Eye className="h-4 w-4 text-muted" /> Облегчённое превью для каталога</span>}
      actions={ready && p?.triangles ? <span className="text-xs text-muted">{p.triangles.toLocaleString("ru-RU")} треугольников</span> : buildBtn ?? undefined}
    >
      {note && <p className="mb-3 text-xs text-muted">{note}</p>}
      {!ready ? (
        <div className="flex h-48 flex-col items-center justify-center gap-1 rounded-xl bg-panel px-4 text-center text-sm text-muted">
          <span>
            {!p || p.status === "missing"
              ? l.published ? "Превью ещё не собрано — покупатель видит заглушку вместо 3D." : "Превью ещё не собрано."
              : p.status === "failed"
                ? "Не удалось построить облегчённое превью."
                : "Превью готовится…"}
          </span>
          {err && <span role="alert" className="text-danger">{err}</span>}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px]">
          <div className="min-w-0">
            <Suspense fallback={<Spinner label="Загрузка просмотрщика…" />}>
              <StlPreview path={apiPath(p!.mesh_url!)} label="Облегчённое превью модели" compact />
            </Suspense>
          </div>
          <div>
            <div className="mb-1.5 text-xs font-medium text-muted">Картинка плитки</div>
            {p!.png_url ? <AuthImage path={apiPath(p!.png_url)} /> : <div className="flex aspect-[4/3] items-center justify-center rounded-xl bg-panel text-xs text-muted">Нет картинки</div>}
          </div>
        </div>
      )}
    </Card>
  );
}

const DIFF_KEYS = ["title", "description", "license", "price_rub", "lang", "version", "category", "summary", "tags", "tech_specs", "distribution"] as const;

/** Отличия: с опубликованной версией (от сервера) или, если её нет, с прошлой ревизией (считаем сами). */
function diffOf(l: ListingDetail): { base: "published" | "previous"; d: ListingDiff } | null {
  if (l.diff?.has_published) return { base: "published", d: l.diff };
  const prev = [...l.revisions].filter((r) => r.n < l.current.n).sort((a, b) => b.n - a.n)[0];
  if (!prev) return null;
  const fields = DIFF_KEYS.filter((k) => JSON.stringify(prev[k] ?? null) !== JSON.stringify(l.current[k] ?? null)).map((k) => ({ field: k, published: prev[k], current: l.current[k] }));
  return { base: "previous", d: { has_published: false, geometry_changed: prev.geometry_sha256 !== l.current.geometry_sha256, fields } };
}

function DiffBlock({ l }: { l: ListingDetail }) {
  const res = diffOf(l);
  if (!res) return <p className="text-sm text-muted">Первая подача — опубликованной версии и прошлых ревизий нет.</p>;
  const d = { ...res.d, fields: res.d.fields.filter((f) => f.field !== "geometry_sha256") };
  const ver = res.d.fields.find((f) => f.field === "version");
  if (!d.fields.length && !d.geometry_changed) return <p className="text-sm text-muted">Карточка и геометрия не изменились.</p>;
  return (
    <div className="space-y-3">
      {d.geometry_changed ? (
        <div className="flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning">
          <Box className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Геометрия изменилась{ver ? `: v${String(ver.published)} → v${String(ver.current)}` : ""}. Хеш STL на момент подачи:{" "}
            <span className="font-mono text-xs">{l.current.geometry_sha256?.slice(0, 12) ?? "—"}…</span>
          </span>
        </div>
      ) : (
        <p className="text-sm text-muted">Геометрия та же (хеш STL совпадает).</p>
      )}
      {d.fields.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-line">
          <table className="w-full table-fixed text-sm">
            <thead>
              <tr className="bg-panel text-left text-xs text-muted">
                <th className="w-[22%] px-3 py-2 font-medium">Поле</th>
                <th className="px-3 py-2 font-medium">{res.base === "published" ? "Опубликовано" : "Прошлая ревизия"}</th>
                <th className="px-3 py-2 font-medium">Новое</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {d.fields.map((f) => (
                <tr key={f.field}>
                  <td className="px-3 py-2 align-top text-ink-2">{FIELD_LABEL[f.field] ?? f.field}</td>
                  <td className="px-3 py-2 align-top text-ink-2 line-through decoration-danger/50">{show(f.published, f.field)}</td>
                  <td className="bg-success-soft/50 px-3 py-2 align-top text-ink">{show(f.current, f.field)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Revisions({ items, currentId, publishedId, reasonText }: { items: Revision[]; currentId: string; publishedId: string | null; reasonText: (code: string) => string }) {
  const sorted = [...items].sort((a, b) => b.n - a.n);
  return (
    <ol className="space-y-3">
      {sorted.map((r) => (
        <li key={r.id} className="rounded-xl border border-line px-3.5 py-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-ink">Ревизия {r.n}</span>
            <span className="text-muted">v{r.version} · {fmtDateTime(r.submitted_at)}</span>
            {r.id === currentId && <Badge tone="accent">текущая</Badge>}
            {r.id === publishedId && <Badge tone="success">в каталоге</Badge>}
            <span className="ml-auto">
              {r.decision ? <Badge tone={r.decision === "publish" ? "success" : r.decision === "reject" ? "danger" : "warning"}>{DECISION_DONE[r.decision] ?? r.decision}</Badge> : <span className="text-xs text-muted">без решения</span>}
            </span>
          </div>
          {r.decision && (
            <div className="mt-2 space-y-1 text-[13px] text-ink-2">
              {(r.reasons?.length ? r.reasons.map((x) => x.text) : r.reason_codes.map(reasonText)).map((t) => (
                <div key={t}>• {t}</div>
              ))}
              {r.comment && <div className="text-ink">«{r.comment}»</div>}
              {r.field_comments && Object.entries(r.field_comments).filter(([, v]) => v).map(([k, v]) => (
                <div key={k}><span className="text-muted">{FIELD_LABEL[k] ?? k}:</span> {v}</div>
              ))}
              <div className="text-xs text-muted">{r.decided_by_email ?? "—"} · {fmtDateTime(r.decided_at)}</div>
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

export default function ModerationCard() {
  const { id = "" } = useParams();
  const { me } = useSession();
  const roles = me?.roles ?? [];
  const { data: l, error, loading, reload } = useApi<ListingDetail>(`/admin/moderation/listings/${encodeURIComponent(id)}`);
  const { data: reasonData } = useApi<ReasonList | ModerationReason[]>("/admin/moderation/reasons");
  const reasons: ModerationReason[] = Array.isArray(reasonData) ? reasonData : (reasonData?.items ?? []);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (error && !l) return (<><BackLink to="/moderation" label="Модерация" /><ErrorBox error={error} onRetry={reload} /></>);
  if (!l) return loading ? <Spinner /> : null;

  const isSuper = roles.includes("superadmin");
  const mayDecide = l.can_decide ?? canDecide(roles, l.export_review);
  const readOnly = !mayDecide;
  const mine = l.assignee?.user_id === me?.user_id;
  const takenByOther = !!l.assignee && !mine;
  const pending = l.status === "pending";

  const act = async (path: "assign" | "release") => {
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      await api(`/admin/moderation/listings/${encodeURIComponent(l.id)}/${path}`, { method: "POST" });
      setNotice(path === "assign" ? "Заявка закреплена за вами" : "Закрепление снято");
      reload();
      void refreshModerationCounts();
    } catch (e) {
      setActionError(e instanceof ApiError && e.code === "listing_assigned" ? `Заявку уже взял ${l.assignee?.email ?? "другой модератор"}` : e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const exportLabel = l.export_class ? EXPORT_CLASSES.find((c) => c.id === l.export_class)?.label ?? l.export_class : null;
  const lastRev = [...l.revisions].filter((r) => r.decision).sort((a, b) => b.n - a.n)[0];
  const last = l.last_decision;
  const reasonRu = (code: string) => reasons.find((r) => r.code === code)?.text_ru ?? code;
  const isEdit = !!l.published && l.published.id !== l.current.id;

  return (
    <>
      <PageHeader
        back={<BackLink to="/moderation" label="Модерация" />}
        title={l.current.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <ListingStatusBadge status={l.status} />
            {l.priority && <Badge tone="accent"><Star className="mr-0.5 h-3 w-3" /> Приоритет</Badge>}
            {isEdit && <Badge tone="warning">Правка опубликованной</Badge>}
            {l.export_review && <Badge tone="warning"><ShieldAlert className="mr-0.5 h-3 w-3" /> Экспортный контроль{exportLabel ? `: ${exportLabel}` : ""}</Badge>}
            <DueTimer due={l.due_at} status={l.status} workdays={l.due_workdays_left} />
            <span>
              Автор:{" "}
              {canAccess(roles, "users") ? (
                <Link to={`/users/${l.author.user_id}`} className="text-accent-text hover:underline">{l.author.email}</Link>
              ) : (
                l.author.email
              )}
            </span>
            <span>
              Объект:{" "}
              {canAccess(roles, "objects") ? (
                <Link to={`/objects/${l.conversation_id}`} className="font-mono text-xs text-accent-text hover:underline">{shortId(l.conversation_id)}</Link>
              ) : (
                <span className="font-mono text-xs">{shortId(l.conversation_id)}</span>
              )}
            </span>
          </span>
        }
        actions={
          pending &&
          mayDecide && (
            <>
              {l.assignee && (
                <span className="text-sm text-ink-2">
                  <Lock className="mr-1 inline h-3.5 w-3.5" />
                  {mine ? "В работе у вас" : `Проверяет ${l.assignee.name || l.assignee.email}`}
                </span>
              )}
              {!l.assignee && (
                <Button variant="primary" disabled={busy} onClick={() => act("assign")}>
                  <Hand className="h-4 w-4" /> Взять в работу
                </Button>
              )}
              {takenByOther && isSuper && (
                <Button disabled={busy} onClick={() => act("assign")}>
                  <Hand className="h-4 w-4" /> Перехватить
                </Button>
              )}
              {mine && (
                <Button disabled={busy} onClick={() => act("release")}>
                  <Undo2 className="h-4 w-4" /> Снять с себя
                </Button>
              )}
            </>
          )
        }
      />

      {notice && <div role="status" className="mb-4 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-sm text-success">{notice}</div>}
      {actionError && <div className="mb-4"><ErrorBox error={actionError} /></div>}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-5">
          <AutocheckBlock
            l={l}
            canRecheck={(l.can_recheck ?? canRecheck(roles)) && l.status === "pending"}
            onDone={(m) => {
              setNotice(m);
              reload();
              void refreshModerationCounts();
            }}
          />

          <Card title={<span className="inline-flex items-center gap-1.5"><Eye className="h-4 w-4 text-muted" /> 3D-просмотр · v{l.current.version}</span>} actions={<span className="text-xs text-muted">просмотр пишется в журнал, без скачивания</span>}>
            <Suspense fallback={<Spinner label="Загрузка просмотрщика…" />}>
              <StlPreview path={previewPath(l)} label={`3D-просмотр модели v${l.current.version}`} />
            </Suspense>
          </Card>

          <LitePreviewCard l={l} canBuild={canManageCatalog(roles)} onBuilt={reload} />

          <SimilarCompare l={l} currentPath={previewPath(l)} />

          <Card title="Вид для покупателя">
            <BuyerView r={l.current} />
          </Card>

          <Card title={l.diff?.has_published ? "Отличия от опубликованной версии" : "Отличия от прошлой ревизии"}>
            <DiffBlock l={l} />
          </Card>

          <div className="grid gap-5 2xl:grid-cols-2">
            <Card title={`Ревизии (${l.revisions.length})`}>
              <Revisions items={l.revisions} currentId={l.current.id} publishedId={l.published?.id ?? null} reasonText={reasonRu} />
            </Card>
            <Card title={<span className="inline-flex items-center gap-1.5"><History className="h-4 w-4 text-muted" /> История автора ({l.author_history.length})</span>} bodyClassName="">
              {l.author_history.length === 0 ? (
                <Empty>Других заявок у автора нет</Empty>
              ) : (
                <Table head={["Заявка", "Статус", "Подана"]} minWidth={420}>
                  {l.author_history.map((h) => (
                    <tr key={h.id} className="hover:bg-panel">
                      <td className={`${td} max-w-[220px]`}>
                        <Link to={`/moderation/${h.id}`} className="line-clamp-2 text-ink hover:text-accent-text">{h.title}</Link>
                        {h.last_decision && h.last_decision.reasons.length > 0 && <div className="mt-0.5 line-clamp-2 text-xs text-muted">{h.last_decision.reasons.map((r) => r.text).join("; ")}</div>}
                      </td>
                      <td className={td}><ListingStatusBadge status={h.status} /></td>
                      <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(h.submitted_at)}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>
          </div>
        </div>

        <div className="min-w-0 space-y-5 xl:sticky xl:top-6 xl:self-start">
          {pending && mayDecide && !(takenByOther && !isSuper) ? (
            <DecisionPanel
              key={l.current.id}
              listing={l}
              reasons={reasons}
              roles={roles}
              onDone={(m) => {
                setNotice(m);
                reload();
                void refreshModerationCounts();
              }}
            />
          ) : (
            <Card title={readOnly ? "Только просмотр" : "Решение"}>
              <div className="space-y-3 text-sm text-ink-2">
                {readOnly && pending && (
                  <p>
                    {l.export_review && roles.includes("moderator")
                      ? "Заявка передана в экспортный контроль: решение принимает роль «Экспортный контроль» или суперадминистратор."
                      : roles.includes("export_control") && !l.export_review
                        ? "Экспортный контроль принимает решения только по заявкам, переданным в экспортный контроль."
                        : "У вашей роли нет права принимать решения по заявкам."}
                  </p>
                )}
                {pending && takenByOther && !readOnly && <p>Заявку проверяет {l.assignee?.email}. Решение может принять он или суперадминистратор.</p>}
                {!pending && <p>Решения принимаются только по заявкам на проверке.</p>}
                {last && (
                  <div className="rounded-xl bg-panel p-3">
                    <div className="mb-1 text-xs text-muted">Последнее решение{lastRev ? ` · ревизия ${lastRev.n}` : ""}</div>
                    <div className="font-medium text-ink">{DECISION_DONE[last.decision] ?? last.decision}</div>
                    {(last.reasons ?? []).map((r) => <div key={r.code} className="text-[13px]">• {r.text}</div>)}
                    {last.comment && <div className="mt-1 text-[13px] text-ink">«{last.comment}»</div>}
                    <div className="mt-1 text-xs text-muted">{lastRev?.decided_by_email ?? "—"} · {fmtDateTime(last.decided_at)}</div>
                  </div>
                )}
              </div>
            </Card>
          )}
          <Card title="Заявка">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
              {([
                ["Подана", fmtDateTime(l.submitted_at)],
                ["Срок", fmtDateTime(l.due_at)],
                ["Ревизия", String(l.current.n)],
                ["Язык", LANG_LABEL[l.current.lang] ?? l.current.lang],
                ["Исполнитель", l.assignee?.email ?? "—"],
                ["Хеш STL", <span key="h" className="font-mono text-xs" title={l.current.geometry_sha256 ?? ""}>{l.current.geometry_sha256 ? `${l.current.geometry_sha256.slice(0, 12)}…` : "—"}</span>],
              ] as [string, React.ReactNode][]).map(([k, v]) => (
                <div key={k} className="min-w-0">
                  <dt className="text-xs text-muted">{k}</dt>
                  <dd className="mt-0.5 truncate text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>
      </div>
    </>
  );
}
