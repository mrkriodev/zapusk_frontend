import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, BadgeCheck, CheckCircle2, Download, FileUp, History, Lock, ShieldCheck, Trash2, WalletCards } from "lucide-react";
import { API_BASE, ApiError, api, apiPath, downloadFile } from "../../api";
import { session, useSession } from "../../session";
import { useApi } from "../../useApi";
import { fmtDate, fmtDateTime } from "../../format";
import {
  BLOCKER_LABEL, CHECK_KIND, CHECK_KINDS, CHECK_RESULT, CLASS_LETTER, DECISION, FACTORY_ERROR, FILE_KIND, MISSING_LABEL, ROLE_LABEL,
  canSeeFullBank, canVerifyCapability, materialName, processName, refreshFactoryCounts, useCatalog,
  type Capability, type CheckKind, type CheckResult, type Decision, type FactoryReason, type OrgCardData, type OrgFile,
} from "../../factory";
import BackLink from "../../components/BackLink";
import DeleteOrgModal from "../../components/DeleteOrgModal";
import { selectCls } from "../../components/selectCls";
import { Badge, Button, Card, Empty, ErrorBox, Field, KV, Modal, PageHeader, Spinner, inputCls } from "../../components/ui";
import { OrgDue, OrgStatusBadge } from "./Orgs";

const dash = <span className="text-subtle">—</span>;
const v = (x: string | null | undefined) => (x ? x : dash);
const fmtSize = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} МБ` : `${Math.max(1, Math.round(n / 1024))} КБ`);

function errText(e: unknown) {
  if (e instanceof ApiError) return FACTORY_ERROR[e.code] ?? e.message;
  return e instanceof Error ? e.message : String(e);
}

/** multipart: api() шлёт только JSON */
async function uploadStaffFile(orgId: string, kind: string, file: File, docDate: string) {
  const fd = new FormData();
  fd.set("kind", kind);
  fd.set("file", file);
  if (docDate) fd.set("doc_date", docDate);
  const h = new Headers();
  const token = session.getToken();
  if (token) h.set("Authorization", `Bearer ${token}`);
  let r: Response;
  try {
    r = await fetch(`${API_BASE}/admin/factory/orgs/${encodeURIComponent(orgId)}/files`, { method: "POST", body: fd, headers: h });
  } catch {
    throw new ApiError(0, "network", "Нет связи с сервером");
  }
  if (!r.ok) {
    let code = `http_${r.status}`;
    let message = `Ошибка сервера (${r.status})`;
    try {
      const d = (await r.json())?.detail;
      if (d?.code) code = d.code;
      if (d?.message) message = d.message;
      else if (typeof d === "string") message = d;
    } catch {
      /* не JSON */
    }
    throw new ApiError(r.status, code, message);
  }
  return (await r.json()) as OrgFile;
}

const today = () => new Date().toISOString().slice(0, 10);

function ResultBadge({ r }: { r: CheckResult | null | undefined }) {
  if (!r) return <Badge>Не отмечена</Badge>;
  const [label, tone] = CHECK_RESULT[r];
  return <Badge tone={tone}>{label}</Badge>;
}

/* ---------- Отметка проверки ---------- */

function CheckModal({ data, kind, onClose, onDone }: { data: OrgCardData; kind: CheckKind; onClose: () => void; onDone: (d: OrgCardData) => void }) {
  const org = data.org;
  const last = data.checks.filter((c) => c.kind === kind).sort((a, b) => b.checked_at.localeCompare(a.checked_at))[0];
  const [result, setResult] = useState<CheckResult>(last?.result === "pending" || !last ? "ok" : last.result);
  const [source, setSource] = useState(last?.source ?? "");
  const [comment, setComment] = useState("");
  const [fileId, setFileId] = useState("");
  const [files, setFiles] = useState<OrgFile[]>(org.files);
  const [upload, setUpload] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const needComment = result === "warning" || result === "fail";

  const submit = async () => {
    if (needComment && !comment.trim()) return setErr("Для «С замечанием» и «Не пройдена» нужен комментарий — он попадёт в историю");
    setBusy(true);
    setErr(null);
    try {
      let fid = fileId || null;
      if (upload) {
        const f = await uploadStaffFile(org.id, kind === "documents" ? "other" : "other", upload, today());
        setFiles((x) => [...x, f]);
        fid = f.id;
      }
      const card = await api<OrgCardData>(`/admin/factory/orgs/${encodeURIComponent(org.id)}/checks`, {
        method: "POST",
        body: { kind, result, source: source.trim() || null, comment: comment.trim() || null, details: {}, file_id: fid },
      });
      onDone(card);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Отметка: ${CHECK_KIND[kind].label}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Отмена</Button>
          <Button variant="primary" disabled={busy} onClick={submit}>
            <CheckCircle2 className="h-4 w-4" /> Сохранить отметку
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-ink-2">{CHECK_KIND[kind].hint}</p>
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium text-ink-2">Результат</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["ok", "warning", "fail", "pending"] as CheckResult[]).map((r) => (
              <label key={r} className={`flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-sm ring-1 transition-colors ${result === r ? "bg-accent-soft text-ink ring-accent" : "bg-card text-ink-2 ring-line-strong hover:bg-panel"}`}>
                <input type="radio" name="result" className="accent-[var(--color-accent)]" checked={result === r} onChange={() => setResult(r)} />
                {CHECK_RESULT[r][0]}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="Источник" hint="Ссылка или название: ЕГРЮЛ ФНС, перечень Росфинмониторинга, OFAC SDN, EU FSF, UK OFSI…">
          <input className={inputCls} value={source} onChange={(e) => setSource(e.target.value)} placeholder="https://egrul.nalog.ru/…" />
        </Field>
        <Field label={needComment ? "Комментарий — обязательно" : "Комментарий"}>
          <textarea className={`${inputCls} h-24 py-2`} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={2000} placeholder={needComment ? "Что найдено и чем это грозит" : "Необязательно"} />
        </Field>
        <Field label="Подтверждение" hint="Выписка или скриншот проверки. Файл увидят только сотрудники.">
          <select className={`${selectCls} w-full`} value={fileId} onChange={(e) => setFileId(e.target.value)} disabled={!!upload}>
            <option value="">Без файла</option>
            {files.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} · {f.kind_label ?? FILE_KIND[f.kind] ?? f.kind}{f.uploaded_by?.staff ? " · сотрудник" : ""}
              </option>
            ))}
          </select>
        </Field>
        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line-strong px-3 py-2.5 text-sm text-ink-2 hover:bg-panel">
          <FileUp className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate">{upload ? upload.name : "Или приложить новый файл"}</span>
          <input type="file" className="sr-only" accept=".pdf,.png,.jpg,.jpeg" onChange={(e) => setUpload(e.target.files?.[0] ?? null)} />
          {upload && (
            <button type="button" className="text-xs text-accent-text hover:underline" onClick={(e) => { e.preventDefault(); setUpload(null); }}>
              Убрать
            </button>
          )}
        </label>
        {err && <ErrorBox error={err} />}
      </div>
    </Modal>
  );
}

/* ---------- Решение ---------- */

function DecisionModal({ data, decision, onClose, onDone }: { data: OrgCardData; decision: Decision; onClose: () => void; onDone: (d: OrgCardData, msg: string) => void }) {
  const meta = DECISION[decision];
  const { data: reasonData } = useApi<FactoryReason[] | { items: FactoryReason[] }>(meta.kind ? `/admin/factory/reasons?kind=${meta.kind}` : null);
  const reasons = (Array.isArray(reasonData) ? reasonData : (reasonData?.items ?? [])).filter((r) => r.active).sort((a, b) => a.sort - b.sort);
  const [code, setCode] = useState("");
  const [comment, setComment] = useState("");
  const [ruleRef, setRuleRef] = useState("");
  const [ruleTouched, setRuleTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const reason = reasons.find((r) => r.code === code);
  const rule = ruleTouched ? ruleRef : (reason?.rule_ref ?? "");

  const submit = async () => {
    setErr(null);
    setMissing([]);
    if (meta.kind && !code) return setErr("Выберите причину из справочника");
    if (decision === "suspend" && !rule.trim()) return setErr("Укажите пункт правил или закона");
    if (decision === "unsuspend" && !comment.trim()) return setErr("Напишите, почему организацию можно подключить снова");
    if ((decision === "close_request" || decision === "close") && !comment.trim()) return setErr("Нужен комментарий: основание выхода или закрытия");
    setBusy(true);
    try {
      const card = await api<OrgCardData>(`/admin/factory/orgs/${encodeURIComponent(data.org.id)}/decision`, {
        method: "POST",
        body: { decision, reason_code: code || null, comment: comment.trim() || null, rule_ref: rule.trim() || null },
      });
      onDone(card, meta.done);
    } catch (e) {
      setErr(errText(e));
      if (e instanceof ApiError && e.code === "checks_incomplete") {
        // missing — в detail; ApiError его не хранит, поэтому берём из карточки
        setMissing(data.approve_blockers);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`${meta.label}: ${data.org.short_name || data.org.legal_name}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Отмена</Button>
          <Button variant={meta.tone} disabled={busy} onClick={submit}>{meta.label}</Button>
        </>
      }
    >
      <div className="space-y-4">
        {decision === "approve" && (
          <p className="text-sm text-ink-2">Организация станет «Проверена» и начнёт получать запросы по активным проверенным строкам паспорта. Фабрикант получит уведомление.</p>
        )}
        {decision === "suspend" && (
          <div className="rounded-xl bg-warning-soft px-3 py-2.5 text-sm text-warning">
            Новые запросы перестанут приходить, текущие заказы ведёт менеджер Фабрики. За санкции и экспортный контроль — в день выявления, в остальных случаях — с уведомлением не позже чем за 3 дня.
          </div>
        )}
        {decision === "close_request" && (
          <div className="rounded-xl bg-warning-soft px-3 py-2.5 text-sm text-warning">
            Организация перейдёт в «Выход запрошен»: правки блокируются, агент выключается, данные будут удалены через 30 дней. Действие только для суперадмина.
          </div>
        )}
        {decision === "close" && (
          <div className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-danger">
            Организация станет «Закрыта». Вернуть её нельзя — фабрикант сможет подать новую заявку.
          </div>
        )}
        {meta.kind && (
          <Field label="Причина">
            <select className={`${selectCls} w-full`} value={code} onChange={(e) => setCode(e.target.value)}>
              <option value="">Выберите причину…</option>
              {reasons.map((r) => (
                <option key={r.code} value={r.code}>{r.text_ru}</option>
              ))}
            </select>
          </Field>
        )}
        {reason && <p className="rounded-xl bg-panel px-3 py-2.5 text-sm text-ink-2">Фабрикант увидит: «{reason.text_ru}»</p>}
        {(decision === "suspend" || decision === "changes" || decision === "reject") && (
          <Field label={decision === "suspend" ? "Пункт правил или закона — обязательно" : "Пункт правил или закона"} hint="По умолчанию — из причины">
            <input className={inputCls} value={rule} onChange={(e) => { setRuleTouched(true); setRuleRef(e.target.value); }} placeholder="Правила для фабрикантов, п. 12.6" />
          </Field>
        )}
        <Field label={decision === "unsuspend" || decision === "close_request" || decision === "close" ? "Комментарий — обязательно" : "Комментарий для фабриканта"}>
          <textarea className={`${inputCls} h-24 py-2`} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={2000} placeholder={decision === "changes" ? "Что именно исправить" : "Необязательно"} />
        </Field>
        {err && <ErrorBox error={err} />}
        {missing.length > 0 && (
          <ul className="list-disc space-y-1 pl-5 text-sm text-danger">
            {missing.map((m) => <li key={m}>{BLOCKER_LABEL(m)}</li>)}
          </ul>
        )}
      </div>
    </Modal>
  );
}

/* ---------- Паспорт ---------- */

function capSummary(c: Capability, catalog: ReturnType<typeof useCatalog>) {
  const rows: [string, React.ReactNode][] = [];
  if (c.materials.length) rows.push(["Материалы", c.materials.map((m) => materialName(catalog, m)).join(", ")]);
  if (c.envelope_mm) rows.push(["Рабочая зона, мм", `${c.envelope_mm.x} × ${c.envelope_mm.y} × ${c.envelope_mm.z}`]);
  if (c.qty_min || c.qty_max) rows.push(["Партия, шт.", `${c.qty_min ?? 1} – ${c.qty_max ?? "∞"}`]);
  if (c.lead_time_days) rows.push(["Срок, дней", String(c.lead_time_days)]);
  const named = (list: string[], key: "post_processing" | "inspection") => list.map((x) => catalog?.[key].find((n) => n.code === x)?.name ?? x).join(", ");
  if (c.post_processing.length) rows.push(["Постобработка", named(c.post_processing, "post_processing")]);
  if (c.inspection.length) rows.push(["Контроль", named(c.inspection, "inspection")]);
  if (c.package_levels.length) rows.push(["Пакет документации", c.package_levels.join(", ")]);
  const machines = (c.params?.machines as { model?: string; count?: number }[] | undefined) ?? [];
  if (machines.length) rows.push(["Оборудование", machines.map((m) => `${m.model ?? "—"}${m.count ? ` × ${m.count}` : ""}`).join(", ")]);
  return rows;
}

function PassportRow({ c, canVerify, onChanged }: { c: Capability; canVerify: boolean; onChanged: (c: Capability) => void }) {
  const catalog = useCatalog();
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const verify = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<Capability>(`/admin/factory/capabilities/${encodeURIComponent(c.id)}/verify`, { method: "POST", body: { verified: !c.verified, comment: comment.trim() || null } });
      onChanged(r);
      setOpen(false);
      setComment("");
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-2xl bg-panel p-4 ring-1 ring-line">
      <div className="flex flex-wrap items-start gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-card text-sm font-semibold text-ink ring-1 ring-line-strong" title={`Класс ${CLASS_LETTER[c.tech_class]}`}>
          {CLASS_LETTER[c.tech_class]}
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-medium text-ink">{processName(catalog, c.process_code)}</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {c.verified ? <Badge tone="success"><BadgeCheck className="mr-0.5 h-3 w-3" /> Проверена {fmtDate(c.verified_at)}</Badge> : <Badge tone="warning">Не проверена</Badge>}
            {!c.active && <Badge>Выключена фабрикантом</Badge>}
          </div>
        </div>
        {canVerify && (
          <Button size="sm" variant={c.verified ? "secondary" : "primary"} onClick={() => setOpen((x) => !x)}>
            {c.verified ? "Снять отметку" : "Отметить проверенной"}
          </Button>
        )}
      </div>
      <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {capSummary(c, catalog).map(([k, val]) => (
          <div key={k} className="min-w-0">
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="break-words text-ink">{val}</dd>
          </div>
        ))}
      </dl>
      {open && (
        <div className="mt-3 space-y-2 border-t border-line pt-3">
          <textarea className={`${inputCls} h-20 py-2`} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={c.verified ? "Почему снимаете отметку" : "Что сверили: оборудование, сертификаты на порошки, образцы"} />
          {err && <ErrorBox error={err} />}
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" onClick={() => setOpen(false)}>Отмена</Button>
            <Button size="sm" variant="primary" disabled={busy} onClick={verify}>{c.verified ? "Снять отметку" : "Подтвердить"}</Button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Карточка ---------- */

export default function FactoryOrgCard() {
  const { id = "" } = useParams();
  const { me } = useSession();
  const roles = me?.roles ?? [];
  const { data: loaded, error, loading, reload } = useApi<OrgCardData>(`/admin/factory/orgs/${encodeURIComponent(id)}`);
  const [override, setOverride] = useState<{ id: string; data: OrgCardData } | null>(null);
  const data = override?.id === id ? override.data : loaded;
  const [checkKind, setCheckKind] = useState<CheckKind | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [historyKind, setHistoryKind] = useState<CheckKind | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const navigate = useNavigate();
  const [fileErr, setFileErr] = useState<string | null>(null);
  const [staffKind, setStaffKind] = useState("other");
  const [staffBusy, setStaffBusy] = useState(false);

  if (error && !data) return (<><BackLink to="/factory" label="Фабрика" /><ErrorBox error={error} onRetry={reload} /></>);
  if (!data) return loading ? <Spinner /> : null;

  const org = data.org;
  const set = (d: OrgCardData) => setOverride({ id, data: d });
  const fullBank = canSeeFullBank(roles) && !org.bank_details?.masked;
  const checkOpen = !["draft", "rejected", "closing", "closed"].includes(org.status);
  const fileName = (fid: string | null) => (fid ? org.files.find((f) => f.id === fid) : undefined);
  const download = async (f: OrgFile) => {
    setFileErr(null);
    try {
      await downloadFile(apiPath(f.admin_url ?? `/admin/factory/orgs/${org.id}/files/${f.id}`), f.name);
    } catch (e) {
      setFileErr(errText(e));
    }
  };
  const staffUpload = async (file: File | undefined) => {
    if (!file) return;
    setStaffBusy(true);
    setFileErr(null);
    try {
      const f = await uploadStaffFile(org.id, staffKind, file, today());
      set({ ...data, org: { ...org, files: [...org.files, f] } });
      setNotice(`Файл «${f.name}» приложен — фабрикант его не видит`);
    } catch (e) {
      setFileErr(errText(e));
    } finally {
      setStaffBusy(false);
    }
  };

  const bank = org.bank_details;

  return (
    <>
      <PageHeader
        back={<BackLink to="/factory" label="Фабрика" />}
        title={org.short_name || org.legal_name}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <OrgStatusBadge status={org.status} />
            {org.requisites_pending && <Badge tone="warning"><WalletCards className="mr-0.5 h-3 w-3" /> Новые реквизиты — перепроверить</Badge>}
            <OrgDue due={org.due_at} status={org.status} overdue={org.overdue} workdays={org.due_workdays_left} hideEmpty />
            <span className="tabular">ИНН {org.inn ?? "—"}</span>
            {org.city && <span>{org.city}</span>}
            {org.submitted_at && <span>Подана {fmtDateTime(org.submitted_at)}</span>}
          </span>
        }
        actions={
          roles.includes("superadmin") ? (
            <Button variant="danger" onClick={() => setDeleting(true)} data-testid="org-delete">
              <Trash2 className="h-4 w-4" /> Удалить организацию
            </Button>
          ) : undefined
        }
      />

      {(org.status === "closing" || org.status === "closed") && (
        <div className="mb-4 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
          {org.status === "closing" ? "Выход запрошен" : "Организация закрыта"}
          {org.exit_requested_at && <> · {fmtDateTime(org.exit_requested_at)}</>}
          {org.data_purge_due_at && <> · данные будут удалены до {fmtDate(org.data_purge_due_at)}</>}. Изменения заблокированы.
        </div>
      )}
      {notice && <div role="status" className="mb-4 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-sm text-success">{notice}</div>}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4">
          <Card title={<span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-accent" /> Проверки</span>} bodyClassName="">
            <ul className="divide-y divide-line">
              {CHECK_KINDS.map((k) => {
                const list = data.checks.filter((c) => c.kind === k).sort((a, b) => b.checked_at.localeCompare(a.checked_at));
                const last = list[0];
                const allowed = data.allowed_checks.includes(k) && checkOpen;
                const f = fileName(last?.file_id ?? null);
                return (
                  <li key={k} className="p-4 sm:px-5">
                    <div className="flex flex-wrap items-start gap-3">
                      <div className="min-w-0 flex-1 basis-56">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-ink">{CHECK_KIND[k].label}</span>
                          <ResultBadge r={data.checks_latest[k] ?? null} />
                        </div>
                        <div className="mt-0.5 text-xs text-muted">{CHECK_KIND[k].hint}</div>
                        {last && (
                          <div className="mt-2 space-y-0.5 text-sm text-ink-2">
                            <div>
                              {last.checked_by?.name || last.checked_by?.email || "сотрудник"} · {fmtDateTime(last.checked_at)}
                            </div>
                            {last.source && (
                              <div className="break-all">
                                Источник: {/^https?:\/\//.test(last.source) ? <a href={last.source} target="_blank" rel="noreferrer" className="text-accent-text hover:underline">{last.source}</a> : last.source}
                              </div>
                            )}
                            {last.comment && <div className="whitespace-pre-wrap break-words">«{last.comment}»</div>}
                            {f && (
                              <button type="button" onClick={() => download(f)} className="inline-flex items-center gap-1 text-accent-text hover:underline">
                                <Download className="h-3.5 w-3.5" /> {f.name}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-2">
                        {list.length > 1 && (
                          <Button size="sm" variant="ghost" onClick={() => setHistoryKind(historyKind === k ? null : k)}>
                            <History className="h-3.5 w-3.5" /> {historyKind === k ? "Скрыть" : `История (${list.length})`}
                          </Button>
                        )}
                        {allowed ? (
                          <Button size="sm" variant={last ? "secondary" : "primary"} onClick={() => setCheckKind(k)}>
                            {last ? "Изменить" : "Отметить"}
                          </Button>
                        ) : (
                          !data.allowed_checks.includes(k) && (
                            <span className="inline-flex items-center gap-1 text-xs text-muted" title="Отметку ставит другая роль">
                              <Lock className="h-3 w-3" /> {k === "documents" ? "Технолог / менеджер" : "Экспортный контроль"}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                    {historyKind === k && (
                      <ol className="mt-3 space-y-2 border-l-2 border-line pl-3">
                        {list.slice(1).map((c) => (
                          <li key={c.id} className="text-sm text-ink-2">
                            <ResultBadge r={c.result} /> <span className="ml-1">{c.checked_by?.email ?? "—"} · {fmtDateTime(c.checked_at)}</span>
                            {c.comment && <div className="mt-0.5 whitespace-pre-wrap break-words text-xs">«{c.comment}»</div>}
                          </li>
                        ))}
                      </ol>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card title="Паспорт возможностей" actions={<span className="text-xs text-muted">{data.capabilities.filter((c) => c.verified).length} из {data.capabilities.length} проверено</span>}>
            {data.capabilities.length === 0 ? (
              <Empty>Фабрикант ещё не заполнил паспорт</Empty>
            ) : (
              <div className="space-y-3">
                {data.capabilities.map((c) => (
                  <PassportRow
                    key={c.id}
                    c={c}
                    canVerify={canVerifyCapability(roles) && checkOpen}
                    onChanged={(nc) => {
                      set({ ...data, capabilities: data.capabilities.map((x) => (x.id === nc.id ? nc : x)) });
                      reload();
                    }}
                  />
                ))}
              </div>
            )}
          </Card>

          <Card title="Данные организации">
            <KV
              items={[
                ["Полное наименование", v(org.legal_name)],
                ["Сокращённое", v(org.short_name)],
                ["ИНН", <span className="tabular">{v(org.inn)}</span>],
                ["ОГРН / ОГРНИП", <span className="tabular">{v(org.ogrn)}</span>],
                ["КПП", <span className="tabular">{v(org.kpp)}</span>],
                ["Регион, город", v([...new Set([org.region, org.city].filter(Boolean))].join(", "))],
                ["Юридический адрес", v(org.legal_address)],
                ["Фактический адрес", v(org.actual_address)],
                ["Сайт", org.website ? <a href={org.website} target="_blank" rel="noreferrer" className="text-accent-text hover:underline">{org.website}</a> : dash],
                ["Почта", v(org.contact_email)],
                ["Телефон", v(org.contact_phone)],
                ["Правила", org.rules?.accepted_version ? `Версия ${org.rules.accepted_version}, ${fmtDateTime(org.rules.accepted_at)}${org.rules.current_accepted ? "" : " — устарела"}` : "Не приняты"],
              ]}
            />
            {org.description && <p className="mt-4 whitespace-pre-wrap break-words border-t border-line pt-4 text-sm text-ink-2">{org.description}</p>}
            {org.certificates && org.certificates.length > 0 && (
              <div className="mt-4 border-t border-line pt-4">
                <div className="mb-2 text-xs text-muted">Сертификаты</div>
                <ul className="space-y-1 text-sm text-ink">
                  {org.certificates.map((c) => (
                    <li key={c.code + (c.number ?? "")}>{c.title}{c.number ? ` № ${c.number}` : ""}{c.valid_until ? `, до ${fmtDate(c.valid_until)}` : ""}</li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          <Card title="Решение">
            {org.status_reason?.text && (
              <div className="mb-3 rounded-xl bg-panel px-3 py-2.5 text-sm text-ink-2">
                <div className="text-xs text-muted">Последняя причина · {fmtDateTime(org.status_reason.at)}</div>
                <div className="mt-0.5 text-ink">{org.status_reason.text}</div>
                {org.status_reason.comment && <div className="mt-1 whitespace-pre-wrap break-words">«{org.status_reason.comment}»</div>}
                {org.status_reason.rule_ref && <div className="mt-1 text-xs">Основание: {org.status_reason.rule_ref}</div>}
              </div>
            )}
            {org.status === "submitted" && (
              data.approve_blockers.length ? (
                <div className="mb-3 rounded-xl bg-warning-soft px-3 py-2.5 text-sm text-warning">
                  <div className="flex items-center gap-1.5 font-medium"><AlertTriangle className="h-4 w-4" /> Одобрить пока нельзя</div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5">
                    {data.approve_blockers.map((b) => <li key={b}>{BLOCKER_LABEL(b)}</li>)}
                  </ul>
                </div>
              ) : (
                <div className="mb-3 rounded-xl bg-success-soft px-3 py-2.5 text-sm text-success">Все проверки отмечены — можно одобрить</div>
              )
            )}
            {org.missing && org.missing.length > 0 && org.status !== "approved" && (
              <p className="mb-3 text-xs text-muted">В заявке не хватает: {org.missing.map((m) => MISSING_LABEL[m] ?? m).join(", ")}</p>
            )}
            {data.allowed_decisions.length ? (
              <div className="flex flex-wrap gap-2">
                {data.allowed_decisions.map((d) => (
                  <Button key={d} variant={DECISION[d].tone} disabled={d === "approve" && data.approve_blockers.length > 0} onClick={() => setDecision(d)}>
                    {DECISION[d].label}
                  </Button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted">
                {org.status === "draft" ? "Черновик — фабрикант ещё не отправил заявку." : org.status === "rejected" ? "Заявка отклонена. Фабрикант может подать новую." : org.status === "closed" ? "Организация закрыта." : "Решение принимает менеджер Фабрики."}
              </p>
            )}
          </Card>

          <Card title="Реквизиты" actions={!fullBank && bank ? <span className="inline-flex items-center gap-1 text-xs text-muted"><Lock className="h-3 w-3" /> Маска</span> : undefined}>
            {bank ? (
              <dl className="space-y-2.5 text-sm">
                {[
                  ["Банк", bank.bank_name],
                  ["БИК", bank.bik],
                  ["Расчётный счёт", bank.account],
                  ["Корр. счёт", bank.corr_account],
                ].map(([k, val]) => (
                  <div key={k}>
                    <dt className="text-xs text-muted">{k}</dt>
                    <dd className="tabular break-all text-ink">{val || "—"}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-sm text-muted">Не заполнены</p>
            )}
            {!fullBank && bank && <p className="mt-3 text-xs text-muted">Полностью реквизиты видят экспортный контроль, финансы и суперадмин.</p>}
          </Card>

          <Card title="Документы" bodyClassName="">
            {org.files.length === 0 ? (
              <Empty>Файлов нет</Empty>
            ) : (
              <ul className="divide-y divide-line">
                {org.files.map((f) => (
                  <li key={f.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-ink" title={f.name}>{f.name}</div>
                      <div className="mt-0.5 text-xs text-muted">
                        {f.kind_label ?? FILE_KIND[f.kind] ?? f.kind} · {fmtSize(f.size)}
                        {f.doc_date && <> · от {fmtDate(f.doc_date)}</>}
                        {f.uploaded_by?.staff && <> · <span className="text-accent-text">сотрудник</span></>}
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" aria-label={`Скачать ${f.name}`} onClick={() => download(f)}>
                      <Download className="h-4 w-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {org.status !== "closing" && org.status !== "closed" && (
            <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3 sm:px-5">
              <select aria-label="Тип файла" className={`${selectCls} min-w-0 flex-1`} value={staffKind} onChange={(e) => setStaffKind(e.target.value)}>
                {Object.entries(FILE_KIND).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
              <label className={`inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-sm font-medium ring-1 ring-line-strong hover:bg-panel-2 ${staffBusy ? "pointer-events-none opacity-60" : ""}`}>
                <FileUp className="h-4 w-4" /> Приложить
                <input type="file" className="sr-only" onChange={(e) => { void staffUpload(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
            </div>
            )}
            {fileErr && <div className="px-4 pb-3"><ErrorBox error={fileErr} /></div>}
            <p className="px-4 pb-3 text-xs text-muted sm:px-5">Каждое скачивание записывается в журнал.</p>
          </Card>

          <Card title="Сотрудники" bodyClassName="">
            <ul className="divide-y divide-line">
              {data.members.map((m) => (
                <li key={m.user_id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-ink">{m.name || m.email}</div>
                    {m.name && <div className="truncate text-xs text-muted">{m.email}</div>}
                  </div>
                  <Badge tone={m.role === "owner" ? "accent" : "neutral"}>{m.role_label ?? ROLE_LABEL[m.role] ?? m.role}</Badge>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="История" bodyClassName="">
            {data.history.length === 0 ? (
              <Empty>Событий нет</Empty>
            ) : (
              <ol className="divide-y divide-line">
                {data.history.map((h) => (
                  <li key={h.id} className="px-4 py-3 text-sm sm:px-5">
                    <div className="font-medium text-ink">{h.action_label ?? h.action}</div>
                    <div className="mt-0.5 text-xs text-muted">
                      {fmtDateTime(h.at)} · {h.actor?.email ?? "система"}{h.actor?.staff ? " (сотрудник)" : ""}
                    </div>
                    {h.reason && <div className="mt-1 whitespace-pre-wrap break-words text-xs text-ink-2">{h.reason}</div>}
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>

      {checkKind && (
        <CheckModal
          data={data}
          kind={checkKind}
          onClose={() => setCheckKind(null)}
          onDone={(d) => {
            set(d);
            setCheckKind(null);
            setNotice(`Отметка «${CHECK_KIND[checkKind].label}» сохранена`);
          }}
        />
      )}
      {decision && (
        <DecisionModal
          data={data}
          decision={decision}
          onClose={() => setDecision(null)}
          onDone={(d, msg) => {
            set(d);
            setDecision(null);
            setNotice(msg);
            void refreshFactoryCounts();
          }}
        />
      )}
      {deleting && (
        <DeleteOrgModal
          orgId={org.id}
          onClose={() => setDeleting(false)}
          onDeleted={(name) => {
            void refreshFactoryCounts();
            navigate("/factory?tab=orgs", { replace: true, state: { notice: `Организация «${name}» удалена.` } });
          }}
        />
      )}
    </>
  );
}
