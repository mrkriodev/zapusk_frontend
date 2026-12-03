import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { Bot, EyeOff, RefreshCw } from "lucide-react";
import { ApiError, api, apiPath, buildPath } from "../../api";
import { useApi } from "../../useApi";
import { useQueryState } from "../../useQueryState";
import { useSession } from "../../session";
import { canManageCatalog } from "../../roles";
import type { ModerationReason, MpListing, MpListingPage, ReasonList } from "../../types";
import { fmtDateTime, fmtNum } from "../../format";
import { LICENSE_LABEL, LISTING_STATUS, fmtRub } from "../../moderation";
import { EXPORT_CLASS_LABEL, LISTING_STATE, categoryLabel, hiddenReasonLabel } from "../../modelplace";
import AuthImage from "../../components/AuthImage";
import SearchInput from "../../components/SearchInput";
import { selectCls } from "../../components/selectCls";
import { Badge, Button, Card, Empty, ErrorBox, Field, Modal, PageHeader, Pagination, Spinner, Table, td } from "../../components/ui";
import { ModelplaceTabs, textareaCls } from "./common";

const LIMIT = 25;

function UnpublishModal({ item, reasons, reasonsError, onClose, onDone }: { item: MpListing; reasons: ModerationReason[]; reasonsError: string | null; onClose: () => void; onDone: (msg: string) => void }) {
  const [code, setCode] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problems: string[] = [];
  if (!code) problems.push("Выберите причину");
  if (!comment.trim()) problems.push("Напишите комментарий — его увидит автор, он же пишется в журнал");

  const submit = async () => {
    setTouched(true);
    if (problems.length) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/modelplace/listings/${encodeURIComponent(item.id)}/unpublish`, { method: "POST", body: { reason_code: code, comment: comment.trim() } });
      onDone(`«${item.title}» снята с публикации. Автор получит уведомление.`);
      onClose();
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Снять с публикации «${item.title}»`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Отмена</Button>
          <Button variant="danger" disabled={busy} onClick={submit}>
            {busy ? "Снимаем…" : "Снять с публикации"}
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-ink-2">Модель пропадёт из каталога. Уже отправленные запросы на покупку останутся у автора и покупателей.</p>
      <div className="space-y-4">
        <Field label="Причина">
          <select className={`${selectCls} w-full`} value={code} onChange={(e) => setCode(e.target.value)}>
            <option value="">Выберите причину</option>
            {reasons.map((r) => (
              <option key={r.code} value={r.code}>{r.text_ru}</option>
            ))}
          </select>
        </Field>
        {reasonsError && <ErrorBox error={reasonsError} />}
        <Field label="Комментарий для автора">
          <textarea className={textareaCls} rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Например: в описании указаны чужие чертежи без разрешения" />
        </Field>
      </div>
      {touched && problems.length > 0 && (
        <ul role="alert" className="mt-3 space-y-0.5 text-xs text-danger">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
      {error && <div className="mt-3"><ErrorBox error={error} /></div>}
    </Modal>
  );
}

function Thumb({ m }: { m: MpListing }) {
  const p = m.preview;
  return (
    <div className="w-16 shrink-0">
      {p?.status === "ready" && p.png_url ? (
        <AuthImage path={apiPath(p.png_url)} alt="" />
      ) : (
        <div className="flex aspect-[4/3] items-center justify-center rounded-xl bg-panel text-center text-[10px] leading-tight text-muted">
          {p?.status === "pending" ? "готовится" : "нет превью"}
        </div>
      )}
    </div>
  );
}

function StateCell({ m, reasonText }: { m: MpListing; reasonText: (code: string) => string }) {
  if (m.status === "unpublished" || m.unpublished_at) {
    return (
      <div className="space-y-0.5">
        <Badge tone="neutral">Снята с публикации</Badge>
        {m.unpublish_reason_code && <div className="text-xs text-ink-2">{reasonText(m.unpublish_reason_code)}</div>}
        {m.unpublish_comment && <div className="line-clamp-4 break-words text-xs text-muted" title={m.unpublish_comment}>{m.unpublish_comment}</div>}
        {m.unpublished_at && <div className="text-xs text-muted tabular">{fmtDateTime(m.unpublished_at)}</div>}
      </div>
    );
  }
  if (m.catalog_visible === false)
    return <span className="inline-block rounded-lg bg-warning-soft px-2 py-0.5 text-xs font-medium leading-snug text-warning">{hiddenReasonLabel(m.hidden_reason)}</span>;
  const pendingEdit = m.status && m.status !== "published" ? LISTING_STATUS[m.status] : null;
  return (
    <div className="space-y-1">
      <Badge tone="success">В каталоге</Badge>
      {pendingEdit && <div className="text-xs text-muted">Правка: {pendingEdit[0].toLowerCase()}</div>}
    </div>
  );
}

export default function Published() {
  const { me } = useSession();
  const canManage = canManageCatalog(me?.roles);
  const [qs, set] = useQueryState(["q", "state", "offset"] as const);
  const offset = Number(qs.offset) || 0;
  const { data, error, loading, reload } = useApi<MpListingPage>(buildPath("/admin/modelplace/listings", { q: qs.q, state: qs.state || "all", limit: LIMIT, offset }));
  const onSearch = useCallback((q: string) => set({ q, offset: "" }), [set]);
  const [target, setTarget] = useState<MpListing | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [building, setBuilding] = useState<string | null>(null);
  const { data: rd, error: rErr } = useApi<ReasonList | ModerationReason[]>("/admin/moderation/reasons?kind=unpublish");
  const allReasons = Array.isArray(rd) ? rd : (rd?.items ?? []);
  const reasons = allReasons.filter((r) => r.kind === "unpublish" && r.active).sort((a, b) => a.sort - b.sort);
  const reasonText = (code: string) => allReasons.find((r) => r.code === code)?.text_ru ?? code;
  const [actionError, setActionError] = useState<string | null>(null);

  const rebuild = async (m: MpListing) => {
    setBuilding(m.id);
    setActionError(null);
    try {
      const p = await api<{ status: string }>(`/admin/modelplace/listings/${encodeURIComponent(m.id)}/preview`, { method: "POST" });
      setNotice(p.status === "ready" ? `Превью «${m.title}» собрано.` : `Превью «${m.title}» поставлено в сборку.`);
      reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBuilding(null);
    }
  };

  return (
    <>
      <PageHeader title="Моделплейс" subtitle={data ? `Моделей: ${fmtNum(data.total)}` : "Каталог моделей, прошедших модерацию"} />
      <ModelplaceTabs />
      {notice && <div role="status" className="mb-4 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-sm text-success">{notice}</div>}
      {actionError && <div className="mb-4"><ErrorBox error={actionError} /></div>}
      <Card bodyClassName="">
        <div className="flex flex-wrap gap-2 border-b border-line p-3 sm:p-4">
          <SearchInput value={qs.q} onChange={onSearch} placeholder="Поиск по названию, автору или ID" className="min-w-[240px] flex-1" />
          <select aria-label="Состояние" className={selectCls} value={qs.state} onChange={(e) => set({ state: e.target.value, offset: "" })}>
            {LISTING_STATE.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
        {error && <div className="p-4"><ErrorBox error={error} onRetry={reload} /></div>}
        {!data && loading && <Spinner />}
        {data && (
          <div className={loading ? "opacity-60 transition-opacity" : ""}>
            {data.items.length === 0 ? (
              <Empty>{qs.q || qs.state ? "Ничего не нашли" : "Опубликованных моделей пока нет"}</Empty>
            ) : (
              <Table head={["Модель", "Автор", "Состояние", "Лицензия и цена", "Интерес", ""]} minWidth={900}>
                {data.items.map((m) => {
                  const canUnpublish = canManage && m.status !== "unpublished" && !m.unpublished_at && m.catalog_visible !== false;
                  const needPreview = canManage && (!m.preview || m.preview.status === "missing" || m.preview.status === "failed");
                  return (
                    <tr key={m.id} className="align-top hover:bg-panel">
                      <td className={`${td} min-w-[260px] max-w-[340px]`}>
                        <div className="flex gap-3">
                          <Thumb m={m} />
                          <div className="min-w-0">
                            <Link to={`/moderation/${m.id}`} className="line-clamp-2 font-medium text-ink hover:text-accent-text">{m.title}</Link>
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              {m.category && <span className="text-xs text-muted">{categoryLabel(m.category)}</span>}
                              {m.lre_label && <Badge tone="accent">ЖРД</Badge>}
                              {m.export_class && <Badge tone="warning">{EXPORT_CLASS_LABEL[m.export_class] ?? m.export_class}</Badge>}
                            </div>
                            <div className="mt-0.5 text-xs text-muted tabular">опубл. {fmtDateTime(m.published_at)}</div>
                          </div>
                        </div>
                      </td>
                      <td className={`${td} max-w-[190px]`}>
                        <div className="break-words">{m.author.name || "—"}</div>
                        <div className="break-words text-xs text-muted">{m.author.email}</div>
                        {m.agent_name && <div className="mt-0.5 inline-flex items-center gap-1 text-xs text-ink-2"><Bot className="h-3.5 w-3.5" /> агент {m.agent_name}</div>}
                      </td>
                      <td className={`${td} min-w-[150px] max-w-[200px]`}><StateCell m={m} reasonText={reasonText} /></td>
                      <td className={`${td} max-w-[150px]`}>
                        <div>{LICENSE_LABEL[m.license] ?? m.license}</div>
                        <div className="tabular text-xs text-muted">{fmtRub(m.price_rub)}</div>
                      </td>
                      <td className={`${td} tabular whitespace-nowrap`}>
                        <div>{fmtNum(m.views)} <span className="text-xs text-muted">просм.</span></div>
                        {m.purchase_requests > 0 ? (
                          <Link to={`/modelplace/requests?listing=${encodeURIComponent(m.id)}`} className="text-sm text-accent-text hover:underline">{fmtNum(m.purchase_requests)} запр.</Link>
                        ) : (
                          <div className="text-xs text-muted">запросов нет</div>
                        )}
                      </td>
                      <td className={`${td} text-right`}>
                        <div className="flex flex-col items-end gap-1.5">
                          {canUnpublish && (
                            <Button size="sm" onClick={() => setTarget(m)}>
                              <EyeOff className="h-3.5 w-3.5" /> Снять
                            </Button>
                          )}
                          {needPreview && (
                            <Button size="sm" disabled={building === m.id} onClick={() => rebuild(m)}>
                              <RefreshCw className={`h-3.5 w-3.5 ${building === m.id ? "animate-spin" : ""}`} /> Превью
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </Table>
            )}
            <Pagination total={data.total} limit={LIMIT} offset={offset} onChange={(o) => set({ offset: String(o || "") })} />
          </div>
        )}
      </Card>
      {target && (
        <UnpublishModal
          item={target}
          reasons={reasons}
          reasonsError={rErr?.message ?? null}
          onClose={() => setTarget(null)}
          onDone={(m) => {
            setNotice(m);
            reload();
          }}
        />
      )}
    </>
  );
}
