import { useState } from "react";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import { ApiError, api, buildPath } from "../../api";
import { useApi } from "../../useApi";
import { useQueryState } from "../../useQueryState";
import { useSession } from "../../session";
import { canManageCatalog } from "../../roles";
import type { MpPurchaseRequest, MpRequestPage, MpRequestStatus } from "../../types";
import { fmtDateTime, fmtNum, shortId } from "../../format";
import { LICENSE_LABEL } from "../../moderation";
import { REQUEST_STATUS } from "../../modelplace";
import { selectCls } from "../../components/selectCls";
import { Badge, Button, Card, Empty, ErrorBox, Field, Modal, PageHeader, Pagination, Spinner, Table, td } from "../../components/ui";
import { ModelplaceTabs, textareaCls } from "./common";

const LIMIT = 25;
const STATUSES = Object.keys(REQUEST_STATUS) as MpRequestStatus[];

function StatusModal({ item, onClose, onDone }: { item: MpPurchaseRequest; onClose: () => void; onDone: (msg: string) => void }) {
  const [status, setStatus] = useState<MpRequestStatus>(item.status);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problems: string[] = [];
  if (status === item.status) problems.push("Выберите новый статус");
  if (!comment.trim()) problems.push("Укажите основание — оно пишется в журнал");

  const submit = async () => {
    setTouched(true);
    if (problems.length) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/modelplace/purchase-requests/${encodeURIComponent(item.id)}/status`, { method: "POST", body: { status, comment: comment.trim() } });
      onDone(`Статус запроса ${shortId(item.id)}: ${REQUEST_STATUS[status].label.toLowerCase()}`);
      onClose();
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Запрос на «${item.listing_title}»`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Отмена</Button>
          <Button variant="primary" disabled={busy} onClick={submit}>{busy ? "Сохранение…" : "Сохранить"}</Button>
        </>
      }
    >
      <dl className="mb-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <div className="min-w-0"><dt className="text-xs text-muted">Покупатель</dt><dd className="mt-0.5 break-words text-ink">{item.buyer.email}</dd></div>
        {item.author && <div className="min-w-0"><dt className="text-xs text-muted">Автор</dt><dd className="mt-0.5 break-words text-ink">{item.author.email}</dd></div>}
        <div className="min-w-0"><dt className="text-xs text-muted">Лицензия</dt><dd className="mt-0.5 text-ink">{LICENSE_LABEL[item.license] ?? item.license}{item.units ? ` · ${item.units} шт.` : ""}</dd></div>
      </dl>
      {item.admin_comment && <p className="mb-3 text-xs text-muted">Прошлое основание: {item.admin_comment}</p>}
      {item.comment && <p className="mb-4 whitespace-pre-wrap break-words rounded-xl bg-panel px-3 py-2 text-sm text-ink-2">«{item.comment}»</p>}
      <div className="space-y-4">
        <Field label="Статус">
          <select className={`${selectCls} w-full`} value={status} onChange={(e) => setStatus(e.target.value as MpRequestStatus)}>
            {STATUSES.map((s) => <option key={s} value={s}>{REQUEST_STATUS[s].label}</option>)}
          </select>
        </Field>
        <Field label="Основание (обязательно)" hint="Пишется в журнал действий администраторов.">
          <textarea className={textareaCls} rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Например: автор связался с покупателем через платформу" />
        </Field>
      </div>
      {touched && problems.length > 0 && (
        <ul role="alert" className="mt-3 space-y-0.5 text-xs text-danger">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
      )}
      {error && <div className="mt-3"><ErrorBox error={error} /></div>}
    </Modal>
  );
}

export default function Requests() {
  const { me } = useSession();
  const canManage = canManageCatalog(me?.roles);
  const [qs, set] = useQueryState(["status", "listing", "offset"] as const);
  const offset = Number(qs.offset) || 0;
  const { data, error, loading, reload } = useApi<MpRequestPage>(buildPath("/admin/modelplace/purchase-requests", { status: qs.status, listing_id: qs.listing, limit: LIMIT, offset }));
  // Фильтр по модели — на сервере (listing_id); повторная проверка на клиенте на случай старого бэкенда
  const items = (data?.items ?? []).filter((r) => !qs.listing || r.listing_id === qs.listing);
  const listingTitle = qs.listing ? items[0]?.listing_title : undefined;
  const [target, setTarget] = useState<MpPurchaseRequest | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <>
      <PageHeader title="Моделплейс" subtitle={data ? `Запросов на покупку: ${fmtNum(data.total)}` : "Запросы покупателей на лицензии моделей"} />
      <ModelplaceTabs />
      {notice && <div role="status" className="mb-4 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-sm text-success">{notice}</div>}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select aria-label="Статус" className={`${selectCls} w-full sm:w-auto`} value={qs.status} onChange={(e) => set({ status: e.target.value, offset: "" })}>
          <option value="">Все статусы</option>
          {STATUSES.map((s) => <option key={s} value={s}>{REQUEST_STATUS[s].label}</option>)}
        </select>
        {qs.listing && (
          <span className="inline-flex h-9 items-center gap-1 rounded-full bg-accent-soft pl-3 pr-1 text-sm text-accent-text">
            <span className="max-w-[260px] truncate">Модель {listingTitle ? `«${listingTitle}»` : shortId(qs.listing)}</span>
            <button type="button" aria-label="Показать запросы по всем моделям" onClick={() => set({ listing: "", offset: "" })} className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-accent/10">
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        )}
      </div>
      <Card bodyClassName="">
        {error && <div className="p-4"><ErrorBox error={error} onRetry={reload} /></div>}
        {!data && loading && <Spinner />}
        {data && (
          <div className={loading ? "opacity-60 transition-opacity" : ""}>
            {items.length === 0 ? (
              <Empty>{qs.status || qs.listing ? "Под условия ничего не подходит" : "Запросов на покупку пока нет"}</Empty>
            ) : (
              <Table head={["Модель", "Покупатель", "Автор", "Лицензия", "Комментарий покупателя", "Статус", ""]} minWidth={940}>
                {items.map((r) => {
                  const st = REQUEST_STATUS[r.status] ?? { label: r.status, tone: "neutral" as const };
                  return (
                    <tr key={r.id} className="hover:bg-panel">
                      <td className={`${td} min-w-[190px] max-w-[260px]`}>
                        <Link to={`/moderation/${r.listing_id}`} className="line-clamp-2 font-medium text-ink hover:text-accent-text">{r.listing_title}</Link>
                        <div className="mt-0.5 text-xs text-muted"><span className="font-mono">{shortId(r.id)}</span> · <span className="tabular">{fmtDateTime(r.created_at)}</span></div>
                      </td>
                      <td className={`${td} max-w-[180px]`}>
                        <div className="break-words">{r.buyer.name || "—"}</div>
                        <div className="break-words text-xs text-muted">{r.buyer.email}</div>
                      </td>
                      <td className={`${td} max-w-[180px]`}>
                        {r.author ? (
                          <>
                            <div className="break-words">{r.author.name || "—"}</div>
                            <div className="break-words text-xs text-muted">{r.author.email}</div>
                          </>
                        ) : <span className="text-subtle">—</span>}
                      </td>
                      <td className={`${td} max-w-[130px]`}>
                        {LICENSE_LABEL[r.license] ?? r.license}
                        {r.units ? <div className="text-xs text-muted">{fmtNum(r.units)} шт.</div> : null}
                      </td>
                      <td className={`${td} max-w-[220px]`}>
                        {r.comment ? <span className="line-clamp-3 break-words text-ink-2">{r.comment}</span> : <span className="text-subtle">—</span>}
                      </td>
                      <td className={`${td} max-w-[180px]`}>
                        <Badge tone={st.tone}>{st.label}</Badge>
                        {r.admin_comment && <div className="mt-1 line-clamp-3 break-words text-xs text-muted" title={r.admin_comment}>{r.admin_comment}</div>}
                        {r.updated_at && r.updated_at.slice(0, 16) !== r.created_at.slice(0, 16) && <div className="mt-0.5 text-xs text-subtle tabular">изм. {fmtDateTime(r.updated_at)}</div>}
                      </td>
                      <td className={`${td} text-right`}>
                        {canManage && r.status !== "cancelled" && <Button size="sm" onClick={() => setTarget(r)}>Статус</Button>}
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
      {target && <StatusModal item={target} onClose={() => setTarget(null)} onDone={(m) => { setNotice(m); reload(); }} />}
    </>
  );
}
