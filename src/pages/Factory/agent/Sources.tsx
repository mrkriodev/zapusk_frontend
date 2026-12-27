import { useEffect, useRef, useState, type DragEvent } from "react";
import { Check, Clock, Download, FileSpreadsheet, FileText, Loader2, NotebookPen, RefreshCw, Replace, Share2, Trash2, UploadCloud, X } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { t } from "../../../i18n/i18n";
import { errorDetail } from "../../../api/repository/FactoryApi";
import {
  sourceFilePath, templatePath, useDeleteFabSourceMutation, useGetFabJobQuery, useGetFabNoteQuery, useGetFabSourcesQuery, usePutFabNoteMutation,
  usePutFabSourceConsentMutation, useReplaceFabSourceMutation, useRetryFabSourceMutation, useUploadFabSourceMutation,
} from "../../../api/repository/FactoryAgentApi";
import type { Org } from "../../../types/apiTypes/FactoryTypes";
import type { Agent, AgentJob, AgentSource, RightsBasis, ShareConsent, SourceKind } from "../../../types/apiTypes/FactoryAgentTypes";
import { downloadPath, fmtDate } from "../util";
import { Btn, Dialog, Notice, Panel, Pill, Select, TextArea, TextInput } from "../ui";
import {
  AGENT_FILE_ACCEPT, AGENT_MAX_MB, CONSENT_VERSION, RIGHTS_BASIS, SHARE_CONSENT, SOURCE_KIND, SOURCE_STATUS, STAGES, TEMPLATES, UPLOAD_KINDS,
  agentCan, agentErrorText, bytes, canUploadKind, num,
} from "./agent";
import { rowErrorText } from "./rowError";
import { Meter } from "./Overview";

const LIVE = ["queued", "processing"];
const isLiveJob = (j?: AgentJob | null) => !!j && (j.status === "queued" || j.status === "running");
/** Задание в очереди с кодом ошибки — не ошибка, а ожидание (например, хранилища поиска): повторять не нужно */
const isWaiting = (j?: AgentJob | null) => !!j && j.status === "queued" && !!j.error_code;
const NOTE_MAX = 20000;

/** Шкала стадий «Загрузка → … → Факты → Оценка». Состояния стадий — от сервера (job.stages), иначе по job.stage */
function Stages({ job }: { job: AgentJob }) {
  const failed = job.status === "failed";
  const cur = job.status === "done" ? STAGES.length : Math.max(0, STAGES.findIndex((s) => s.id === job.stage));
  const items = job.stages?.length
    ? job.stages.filter((x) => x.code !== "done").map((x) => ({ id: x.code, label: STAGES.find((s) => s.id === x.code)?.label ?? x.label ?? x.code, unit: STAGES.find((s) => s.id === x.code)?.unit ?? "", state: x.state === "running" ? "current" : x.state === "pending" ? "todo" : x.state }))
    : STAGES.map((s, i) => ({ ...s, state: i < cur ? "done" : i === cur ? (failed ? "failed" : "current") : "todo" }));
  const waiting = isWaiting(job);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1"><Meter value={job.progress / 100} tone={failed ? "danger" : waiting ? "warning" : "accent"} /></div>
        <span className="shrink-0 text-xs tabular-nums text-ink-2">{Math.floor(job.progress)} %</span>
      </div>
      <ol className="flex flex-wrap gap-1.5">
        {items.map((s, i) => {
          const state = waiting && s.state === "current" ? "waiting" : s.state;
          const c = job.stage_progress?.[s.id];
          const counter = state === "current" && c && (c.total || c.done) ? (c.total ? `${num(c.done ?? 0)}/${num(c.total)}` : num(c.done ?? 0)) : null;
          const cls =
            state === "done" ? "bg-success-soft text-success"
            : state === "current" ? "bg-accent-soft text-accent ring-1 ring-accent/40"
            : state === "waiting" ? "bg-warning-soft text-warning ring-1 ring-warning/40"
            : state === "failed" ? "bg-danger-soft text-danger" : "bg-panel-2 text-muted";
          return (
            <li key={s.id} aria-current={state === "current" ? "step" : undefined} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ${cls}`}>
              {state === "done" ? <Check className="h-3 w-3" /> : state === "failed" ? <X className="h-3 w-3" /> : state === "waiting" ? <Clock className="h-3 w-3" /> : <span className="tabular-nums">{i + 1}</span>}
              <span>{t(s.label)}</span>
              {counter && <span className="tabular-nums">· {counter}{s.unit ? ` ${t(s.unit)}` : ""}</span>}
            </li>
          );
        })}
      </ol>
      {waiting && (
        <p className="flex items-center gap-1.5 text-xs text-warning">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          {job.error_code === "qdrant_unavailable" ? t("Ждёт хранилище поиска") : t("Ждёт повтора")}
          {(job.attempts ?? 0) > 0 && <> · {t("попытка {n}", { n: String(job.attempts) })}</>}
          <span className="text-muted">· {t("продолжится само, ничего делать не нужно")}</span>
        </p>
      )}
    </div>
  );
}

/** Ошибки строк шаблона: «Строка N: …» */
function RowErrors({ job }: { job?: AgentJob | null }) {
  const errs = job?.result?.errors ?? [];
  if (!errs.length) return null;
  const shown = errs.slice(0, 8);
  return (
    <ul className="mt-1.5 space-y-0.5 rounded-xl bg-danger-soft/60 px-3 py-2 text-xs text-ink-2">
      {shown.map((e, i) => (
        <li key={i} className="[overflow-wrap:anywhere]">{e.row != null ? <span className="font-medium text-danger">{t("Строка {n}", { n: String(e.row) })}: </span> : null}{rowErrorText(e.message)}</li>
      ))}
      {errs.length > shown.length && <li className="text-muted">{t("и ещё {n}", { n: String(errs.length - shown.length) })}</li>}
    </ul>
  );
}

/** Удаление источника из ядра (задание fab_disable): опрос, пока не закончится */
function RemovingJob({ org, jobId, onDone }: { org: string; jobId: string; onDone: () => void }) {
  const { data } = useGetFabJobQuery({ org, id: jobId }, { pollingInterval: 2000, skipPollingIfUnfocused: true });
  const finished = !!data && !isLiveJob(data);
  useEffect(() => {
    if (finished) onDone();
  }, [finished, onDone]);
  return (
    <p className="mt-1.5 flex items-center gap-1.5 text-xs text-ink-2">
      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
      {data?.status === "failed" ? agentErrorText(data.error_code ?? undefined, data.error ?? undefined) : t("Удаляется из ядра…")}
    </p>
  );
}

/** Опрос задания раз в 2 с, пока оно в очереди или идёт; по завершении — обновить список */
function LiveJob({ org, source, onDone }: { org: string; source: AgentSource; onDone: () => void }) {
  const { data } = useGetFabJobQuery({ org, id: source.job!.id }, { pollingInterval: 2000, skipPollingIfUnfocused: true });
  const job = data ?? source.job!;
  const finished = !!data && !isLiveJob(data);
  useEffect(() => {
    if (finished) onDone();
  }, [finished, onDone]);
  return <Stages job={job} />;
}

function TemplatesPanel({ org, agent, highlight, onUpload }: { org: Org; agent: Agent; highlight: string | null; onUpload: (kind: SourceKind) => void }) {
  const [err, setErr] = useState<string | null>(null);
  return (
    <Panel title={t("Шаблоны XLSX")}>
      <p className="mb-3 text-sm text-ink-2">{t("Самый точный путь: скачайте шаблон, заполните и загрузите. Шаблон разбирается без модели, и данные сразу становятся подтверждёнными фактами.")}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {TEMPLATES.filter((tp) => !agent.templates || agent.templates.some((x) => x.name === tp.id)).map((tp) => {
          const can = canUploadKind(agent, org.my_role, tp.kind);
          return (
            <div key={tp.id} className={`flex min-w-0 flex-col gap-2 rounded-2xl bg-card p-4 ring-1 ${highlight === tp.id ? "ring-2 ring-accent" : "ring-line/70"}`}>
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 shrink-0 text-success" strokeWidth={1.6} />
                <span className="font-medium text-ink">{t(tp.label)}</span>
              </div>
              <p className="flex-1 text-xs leading-relaxed text-muted">{t(tp.hint)}</p>
              <div className="flex flex-wrap gap-2">
                <Btn size="sm" onClick={() => downloadPath(templatePath(org.id, tp.id), `zapusk-${tp.id}.xlsx`).catch(() => setErr(t("Не удалось скачать шаблон.")))}>
                  <Download className="h-3.5 w-3.5" />{t("Скачать")}
                </Btn>
                {can && <Btn size="sm" variant="ghost" onClick={() => onUpload(tp.kind)}><UploadCloud className="h-3.5 w-3.5" />{t("Загрузить")}</Btn>}
              </div>
            </div>
          );
        })}
      </div>
      {err && <p role="alert" className="mt-3 text-sm text-danger">{err}</p>}
    </Panel>
  );
}

function UploadDialog({ org, agent, file, initialKind, onClose }: { org: Org; agent: Agent; file: File; initialKind?: SourceKind; onClose: () => void }) {
  const kinds = UPLOAD_KINDS.filter((k) => canUploadKind(agent, org.my_role, k));
  const guess: SourceKind = initialKind && kinds.includes(initialKind) ? initialKind : /\.xlsx$/i.test(file.name) && kinds.includes("template_machines") ? "template_machines" : kinds.includes("machine_passport") ? "machine_passport" : kinds[0];
  const [kind, setKind] = useState<SourceKind>(guess);
  const [title, setTitle] = useState(file.name.replace(/\.[^.]+$/, ""));
  const [rights, setRights] = useState<RightsBasis>("own");
  const [noThird, setNoThird] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upload, { isLoading }] = useUploadFabSourceMutation();
  const submit = async () => {
    setError(null);
    if (!title.trim()) return setError(t("Укажите название."));
    if (!noThird) return setError(t("Подтвердите, что в файле нет чужих конфиденциальных данных."));
    try {
      await upload({ org: org.id, file, kind, title: title.trim(), rights_basis: rights, no_third_party_confidential: true }).unwrap();
      onClose();
    } catch (e) {
      const d = errorDetail(e);
      setError(agentErrorText(d.code, d.message));
    }
  };
  return (
    <Dialog
      title={t("Новый источник")}
      onClose={onClose}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose}>{t("Отмена")}</Btn>
          <Btn variant="primary" disabled={isLoading} onClick={submit}><UploadCloud className="h-4 w-4" />{isLoading ? t("Загружаем…") : t("Загрузить")}</Btn>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-2xl bg-panel p-3 ring-1 ring-line/70">
          <FileText className="h-5 w-5 shrink-0 text-muted" strokeWidth={1.6} />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-ink" title={file.name}>{file.name}</p>
            <p className="text-xs text-muted">{bytes(file.size)}</p>
          </div>
        </div>
        <Select label={t("Что это за документ")} value={kind} onChange={(e) => setKind(e.target.value as SourceKind)}>
          {kinds.map((k) => <option key={k} value={k}>{t(SOURCE_KIND[k])}</option>)}
        </Select>
        <TextInput label={t("Название")} value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} />
        <fieldset>
          <legend className="mb-1.5 text-sm text-muted">{t("Основание")}</legend>
          <div className="space-y-2">
            {(Object.keys(RIGHTS_BASIS) as RightsBasis[]).map((r) => (
              <label key={r} className={`flex cursor-pointer items-start gap-3 rounded-2xl p-3 ring-1 ${rights === r ? "bg-accent-soft ring-accent/40" : "bg-card ring-line"}`}>
                <input type="radio" name="rights" checked={rights === r} onChange={() => setRights(r)} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-accent)]" />
                <span className="min-w-0">
                  <span className="block text-sm text-ink">{t(RIGHTS_BASIS[r].label)}</span>
                  <span className="block text-xs text-muted">{t(RIGHTS_BASIS[r].hint)}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" checked={noThird} onChange={(e) => setNoThird(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-accent)]" />
          <span className="text-sm text-ink">{t("Файл не содержит чужих конфиденциальных данных — например, данных заказчиков вне платформы")}<span className="text-danger"> *</span></span>
        </label>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function ConsentDialog({ org, source, onClose }: { org: Org; source: AgentSource; onClose: () => void }) {
  const [value, setValue] = useState<ShareConsent>(source.share_consent);
  const [save, { isLoading }] = usePutFabSourceConsentMutation();
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog
      title={t("Передача данных платформе")}
      onClose={onClose}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose}>{t("Отмена")}</Btn>
          <Btn
            variant="primary"
            disabled={isLoading || value === source.share_consent}
            onClick={async () => {
              try {
                await save({ org: org.id, id: source.id, share_consent: value, consent_version: CONSENT_VERSION }).unwrap();
                onClose();
              } catch (e) {
                const d = errorDetail(e);
                setError(agentErrorText(d.code, d.message));
              }
            }}
          >
            {t("Сохранить")}
          </Btn>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-ink-2">{t("По умолчанию источник остаётся только в ядре вашей организации. Согласие даётся отдельно для каждого источника, его можно отозвать — переданные копии удалятся.")}</p>
        {(Object.keys(SHARE_CONSENT) as ShareConsent[]).map((c) => (
          <label key={c} className={`flex cursor-pointer items-center gap-3 rounded-2xl p-3 ring-1 ${value === c ? "bg-accent-soft ring-accent/40" : "bg-card ring-line"}`}>
            <input type="radio" name="consent" checked={value === c} onChange={() => setValue(c)} className="h-4 w-4 shrink-0 accent-[var(--color-accent)]" />
            <span className="text-sm text-ink">{t(SHARE_CONSENT[c])}</span>
          </label>
        ))}
        <p className="text-xs text-muted">{t("Текст согласия готовит юрист платформы; до его утверждения это черновая редакция.")}</p>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function IconBtn({ label, onClick, danger, children, disabled }: { label: string; onClick: () => void; danger?: boolean; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted disabled:opacity-50 ${danger ? "hover:bg-danger-soft hover:text-danger" : "hover:bg-panel-2 hover:text-ink"}`}
    >
      {children}
    </button>
  );
}

function SourceRow({ org, agent, s, refetch }: { org: Org; agent: Agent; s: AgentSource; refetch: () => void }) {
  const st = SOURCE_STATUS[s.status] ?? SOURCE_STATUS.queued;
  const can = canUploadKind(agent, org.my_role, s.kind) && org.status !== "closing";
  const [confirmDel, setConfirmDel] = useState(false);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removingJob, setRemovingJob] = useState<string | null>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const [replace, { isLoading: replacing }] = useReplaceFabSourceMutation();
  const [retry, { isLoading: retrying }] = useRetryFabSourceMutation();
  const [remove, { isLoading: removing }] = useDeleteFabSourceMutation();
  const live = LIVE.includes(s.status) && s.job && isLiveJob(s.job);
  const waiting = isWaiting(s.job);
  // Права на действия присылает сервер (can_*); если их нет — считаем по роли
  const canReplace = (s.can_replace ?? can) && !live && !removingJob;
  const canDelete = (s.can_delete ?? can) && !live && !removingJob;
  const canRetry = (s.can_retry ?? can) && s.status === "failed" && s.job?.status !== "queued" && !removingJob;
  const run = async (p: Promise<unknown>) => {
    setError(null);
    try {
      return await p;
    } catch (e) {
      const d = errorDetail(e);
      setError(agentErrorText(d.code, d.message));
      return null;
    }
  };
  const download = () => downloadPath(sourceFilePath(org.id, s.id), s.file_name || `${s.title}.${s.file_ext ?? "bin"}`).catch(() => setError(t("Не удалось скачать файл.")));

  return (
    <li className="px-3 py-3 sm:px-4">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1 sm:flex-nowrap">
        {s.kind.startsWith("template_") ? <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-success" strokeWidth={1.6} /> : <FileText className="mt-0.5 h-5 w-5 shrink-0 text-muted" strokeWidth={1.6} />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="min-w-0 text-sm font-medium text-ink [overflow-wrap:anywhere]">{s.title}</p>
            {waiting ? <Pill tone="bg-warning-soft text-warning">{t("Ждёт")}</Pill> : <Pill tone={st.tone}>{t(st.label)}</Pill>}
            {s.version > 1 && <Pill tone="bg-panel-2 text-ink-2">{t("версия {v}", { v: String(s.version) })}</Pill>}
            {s.share_consent !== "none" && <Pill tone="bg-accent-soft text-accent"><Share2 className="h-3 w-3" />{t(SHARE_CONSENT[s.share_consent])}</Pill>}
          </div>
          <p className="mt-0.5 text-xs text-muted [overflow-wrap:anywhere]">
            {t(SOURCE_KIND[s.kind] ?? s.kind)}
            {s.file_name && <> · {s.file_name}</>}
            {s.file_size != null && <> · {bytes(s.file_size)}</>}
            {s.pages ? <> · {t("{n} стр.", { n: String(s.pages) })}</> : null}
            {" · "}{fmtDate(s.created_at)}
            {s.uploaded_by?.name && <> · {s.uploaded_by.name}</>}
          </p>
          {s.status === "active" && (
            <p className="mt-1 text-xs text-ink-2">
              {t("Фрагментов: {c} · фактов: {f}", { c: num(s.chunks_total), f: num(s.facts_total) })}
              {(s.facts_pending ?? 0) > 0 && <span className="text-warning"> · {t("ждут подтверждения: {n}", { n: String(s.facts_pending) })}</span>}
            </p>
          )}
          {s.status === "active" && <RowErrors job={s.job} />}
          {(s.status === "failed" || s.status === "needs_ocr") && (
            <>
              <p className={`mt-1 text-xs ${s.status === "failed" ? "text-danger" : "text-warning"}`}>
                {s.status === "needs_ocr"
                  ? t("В файле нет текстового слоя. Распознавание сканов появится позже — загрузите PDF с текстом или DOCX.")
                  : s.job?.error_code ? agentErrorText(s.job.error_code, s.job.error ?? s.status_message ?? t("Обработка не удалась.")) : s.status_message || t("Обработка не удалась.")}
              </p>
              {s.status === "failed" && <RowErrors job={s.job} />}
            </>
          )}
          {(live || waiting) && !removingJob && <div className="mt-2"><LiveJob org={org.id} source={s} onDone={refetch} /></div>}
          {removingJob && <RemovingJob org={org.id} jobId={removingJob} onDone={() => { setRemovingJob(null); refetch(); }} />}
          {error && <p role="alert" className="mt-1 text-xs text-danger">{error}</p>}
        </div>
        <div className="-ml-2 flex w-full items-center pl-8 empty:hidden sm:ml-0 sm:w-auto sm:shrink-0 sm:pl-0">
          {canRetry && (
            <Btn size="sm" variant="ghost" disabled={retrying} onClick={() => run(retry({ org: org.id, id: s.id }).unwrap())}>
              <RefreshCw className={`h-3.5 w-3.5 ${retrying ? "animate-spin" : ""}`} /><span>{t("Повторить")}</span>
            </Btn>
          )}
          {s.file_url && !removingJob && (
            <IconBtn label={t("Скачать файл")} onClick={download}><Download className="h-4 w-4" /></IconBtn>
          )}
          {agentCan(agent, org.my_role, "consent") && s.status === "active" && !removingJob && (
            <IconBtn label={t("Передача данных платформе")} onClick={() => setConsent(true)}><Share2 className="h-4 w-4" /></IconBtn>
          )}
          {canReplace && (
            <>
              <input ref={replaceInput} type="file" accept={AGENT_FILE_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { const f = e.target.files?.[0]; if (f) void run(replace({ org: org.id, id: s.id, file: f }).unwrap()); e.target.value = ""; }} />
              <IconBtn label={t("Заменить файл")} disabled={replacing} onClick={() => replaceInput.current?.click()}><Replace className="h-4 w-4" /></IconBtn>
            </>
          )}
          {canDelete && <IconBtn label={t("Удалить")} danger onClick={() => setConfirmDel(true)}><Trash2 className="h-4 w-4" /></IconBtn>}
        </div>
      </div>
      {confirmDel && (
        <Dialog
          title={t("Удалить источник?")}
          onClose={() => setConfirmDel(false)}
          footer={
            <>
              <Btn variant="ghost" onClick={() => setConfirmDel(false)}>{t("Отмена")}</Btn>
              <Btn
                variant="danger"
                disabled={removing}
                onClick={async () => {
                  const r = (await run(remove({ org: org.id, id: s.id }).unwrap())) as { job?: AgentJob } | null;
                  if (r?.job?.id && isLiveJob(r.job)) setRemovingJob(r.job.id);
                  setConfirmDel(false);
                }}
              >
                <Trash2 className="h-4 w-4" />{t("Удалить")}
              </Btn>
            </>
          }
        >
          <p className="text-sm text-ink-2">{t("«{title}»: фрагменты текста удалятся из ядра, факты из этого источника перестанут участвовать в оценке, файл будет удалён.", { title: s.title })}</p>
        </Dialog>
      )}
      {consent && <ConsentDialog org={org} source={s} onClose={() => setConsent(false)} />}
    </li>
  );
}

/** Свободный текст «О производстве» — становится отдельным источником ядра (kind note) */
function NotePanel({ org, agent }: { org: Org; agent: Agent }) {
  const { data, isLoading } = useGetFabNoteQuery(org.id);
  const [save, { isLoading: saving }] = usePutFabNoteMutation();
  const [text, setText] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const canEdit = agentCan(agent, org.my_role, "upload") && org.status !== "closing";
  const value = text ?? data?.text ?? "";
  const dirty = text !== null && text.trim() !== (data?.text ?? "").trim();
  const src = data?.source;
  const busy = !!src && LIVE.includes(src.status);
  if (isLoading || (!canEdit && !data?.text)) return null;
  return (
    <Panel title={<span className="inline-flex items-center gap-2"><NotebookPen className="h-4 w-4 text-muted" strokeWidth={1.8} />{t("О производстве")}</span>}>
      <p className="mb-3 text-sm text-ink-2">{t("Чего нет в документах: особые условия, наценки, ограничения по загрузке. Агент учитывает этот текст наравне с источниками.")}</p>
      <TextArea
        label={t("Текст")}
        rows={5}
        value={value}
        maxLength={NOTE_MAX}
        readOnly={!canEdit}
        onChange={(e) => { setText(e.target.value); setMsg(null); }}
        placeholder={t("Например: работаем с титаном и никелевыми сплавами, срочные заказы — с наценкой 30 %.")}
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs tabular-nums text-muted">
          {t("{n} из {max} знаков", { n: num(value.length), max: num(NOTE_MAX) })}
          {src && <> · {busy ? t("обрабатывается") : t(SOURCE_STATUS[src.status]?.label ?? src.status)}</>}
        </span>
        {canEdit && (
          <Btn
            size="sm"
            variant="primary"
            disabled={!dirty || saving || busy}
            onClick={async () => {
              setMsg(null);
              try {
                await save({ org: org.id, text: value }).unwrap();
                setText(null);
                setMsg({ tone: "ok", text: value.trim() ? t("Сохранено. Агент обработает текст за пару минут.") : t("Текст удалён из ядра.") });
              } catch (e) {
                const d = errorDetail(e);
                setMsg({ tone: "err", text: agentErrorText(d.code, d.message) });
              }
            }}
          >
            {saving ? t("Сохраняем…") : t("Сохранить")}
          </Btn>
        )}
      </div>
      {msg && <p role={msg.tone === "err" ? "alert" : "status"} className={`mt-2 text-sm ${msg.tone === "err" ? "text-danger" : "text-success"}`}>{msg.text}</p>}
    </Panel>
  );
}

export default function Sources({ org, agent }: { org: Org; agent: Agent }) {
  const [params] = useSearchParams();
  const { data: sources, isLoading, error, refetch } = useGetFabSourcesQuery({ org: org.id });
  const anyLive = !!sources?.some((s) => LIVE.includes(s.status));
  // Пока что-то обрабатывается — обновляем список (новые счётчики, статус), задания опрашиваются отдельно
  useGetFabSourcesQuery({ org: org.id }, { pollingInterval: anyLive ? 5000 : 0, skip: !anyLive });
  const canAny = UPLOAD_KINDS.some((k) => canUploadKind(agent, org.my_role, k)) && org.status !== "closing";
  const [picked, setPicked] = useState<{ file: File; kind?: SourceKind } | null>(null);
  const [pendingKind, setPendingKind] = useState<SourceKind | undefined>();
  const [drag, setDrag] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // Текст «О производстве» живёт в своей панели, в списке файлов его не показываем
  const visible = (sources ?? []).filter((s) => s.status !== "removed" && s.kind !== "note");

  const take = (file: File | undefined, kind?: SourceKind) => {
    setErr(null);
    if (!file) return;
    if (file.size > AGENT_MAX_MB * 1024 * 1024) return setErr(agentErrorText("file_too_large"));
    if (!/\.(pdf|docx|xlsx|csv|txt|md)$/i.test(file.name)) return setErr(agentErrorText("invalid_file"));
    setPicked({ file, kind });
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    take(e.dataTransfer.files?.[0], pendingKind);
  };
  const quota = agent.quota_bytes ? agent.storage_bytes / agent.quota_bytes : 0;

  return (
    <div className="space-y-4">
      <TemplatesPanel org={org} agent={agent} highlight={params.get("template")} onUpload={(k) => { setPendingKind(k); input.current?.click(); }} />

      <Panel
        title={t("Источники")}
        actions={<span className="text-xs tabular-nums text-muted">{t("Занято {used} из {q}", { used: bytes(agent.storage_bytes), q: bytes(agent.quota_bytes) })}</span>}
      >
        {canAny && (
          <div
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={onDrop}
            className={`mb-4 flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors ${drag ? "border-accent bg-accent-soft" : "border-line-strong bg-card"}`}
          >
            <UploadCloud className="h-7 w-7 text-muted" strokeWidth={1.5} />
            <p className="text-sm text-ink">{t("Перетащите файл сюда или")}{" "}
              <button type="button" className="font-medium text-accent hover:underline" onClick={() => { setPendingKind(undefined); input.current?.click(); }}>{t("выберите на компьютере")}</button>
            </p>
            <p className="max-w-md text-xs text-muted">{t("Паспорта машин, сертификаты порошков, техкарты, прайсы. PDF с текстом, DOCX, XLSX, CSV, TXT или MD до 50 МБ.")}</p>
            <input ref={input} type="file" accept={AGENT_FILE_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { take(e.target.files?.[0], pendingKind); e.target.value = ""; }} />
          </div>
        )}
        {!canAny && org.status !== "closing" && <div className="mb-4"><Notice tone="info">{t("Загружать источники могут владелец и технолог, прайсы и ставки — владелец и менеджер.")}</Notice></div>}
        {quota > 0.9 && <div className="mb-4"><Notice tone="warning">{t("Место для файлов почти закончилось. Удалите старые версии источников.")}</Notice></div>}
        {err && <p role="alert" className="mb-3 text-sm text-danger">{err}</p>}

        {isLoading ? (
          <p className="py-6 text-center text-sm text-muted">{t("Загружаем…")}</p>
        ) : error ? (
          <Notice tone="danger">{agentErrorText(errorDetail(error).code)}</Notice>
        ) : visible.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted">{t("Источников пока нет. Начните с шаблона «Машины» — это займёт 10 минут.")}</p>
        ) : (
          <ul className="divide-y divide-line/70 overflow-hidden rounded-2xl bg-card ring-1 ring-line/70">
            {visible.map((s) => <SourceRow key={s.id} org={org} agent={agent} s={s} refetch={refetch} />)}
          </ul>
        )}
      </Panel>
      <NotePanel org={org} agent={agent} />
      {picked && <UploadDialog org={org} agent={agent} file={picked.file} initialKind={picked.kind} onClose={() => setPicked(null)} />}
    </div>
  );
}
