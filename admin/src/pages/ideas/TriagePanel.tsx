import { useState } from "react";
import { Link } from "react-router-dom";
import { Bot, Layers, RefreshCw } from "lucide-react";
import { api, ApiError } from "../../api";
import type { IdeaDetail, IdeaFlagCode, IdeaLang, IdeaRef, IdeaTriageStatus } from "../../types";
import { FLAGS, IDEA_SECTION, IDEA_TYPE, LANG_NAME, canBeMergeTarget } from "../../ideas";
import { fmtDateTime } from "../../format";
import { Badge, Button, Card } from "../../components/ui";
import ReasonModal from "../../components/ReasonModal";

const STATUS: Record<IdeaTriageStatus, string> = { pending: "Разбор идёт", ok: "Разбор готов", failed: "Не удалось разобрать", skipped: "Разбор пропущен" };
const ERROR: Record<string, string> = { timeout: "Модель не ответила вовремя.", ollama_unavailable: "Локальная модель недоступна.", invalid_model_output: "Модель вернула некорректный результат.", ollama_error: "Локальная модель вернула ошибку.", non_local_model: "Настроена не локальная модель — разбор не запускался, текст идеи никуда не передавался." };

// Бэкенд пишет error как «код: пояснение»; показываем русский текст по коду.
function errorText(error: string | null | undefined) {
  const code = (error ?? "").split(":")[0].trim();
  return ERROR[code] ?? "Произошла ошибка локального разбора.";
}

export function TriageLabels({ triage, restricted }: { triage?: { status: IdeaTriageStatus; flags: IdeaFlagCode[]; duplicate_number: number | null } | null; restricted?: boolean }) {
  return (
    <div className="mt-1.5 flex flex-wrap gap-1" aria-label="Разбор агентом">
      <Badge tone={triage?.status === "failed" ? "warning" : triage?.status === "ok" ? "success" : "neutral"}>{triage ? (STATUS[triage.status] ?? "Разбор") : "Разбора пока нет"}</Badge>
      {triage?.flags.map((f) => <Badge key={f} tone={f === "lrd" ? "danger" : "warning"} title={FLAGS[f]?.[1]}>{FLAGS[f]?.[0] ?? f}</Badge>)}
      {restricted && !triage?.flags.includes("lrd") && <Badge tone="danger">Ограниченная публикация</Badge>}
      {triage?.duplicate_number != null && <Badge tone="accent">Возможный дубль №{triage.duplicate_number}</Badge>}
    </div>
  );
}

export function AgentLabel({ name }: { name?: string | null }) {
  return <span className="inline-flex min-w-0 max-w-full items-start gap-1 rounded-lg bg-panel-2 px-2 py-0.5 text-xs text-ink-2"><Bot className="mt-0.5 h-3 w-3 shrink-0" /><span className="min-w-0 [overflow-wrap:anywhere]">Отправлена агентом{name ? ` · ${name}` : ""}</span></span>;
}

export type ReplyDraft = { text: string; lang: IdeaLang; nonce: number };

export default function TriagePanel({ idea, editable, mayMerge, mayReply, onDone, onMerge, onDraft }: {
  idea: IdeaDetail; editable: boolean; mayMerge: boolean; mayReply: boolean; onDone: (message: string, warning?: boolean) => void; onMerge: (r: IdeaRef) => void; onDraft: (text: string, lang: IdeaLang) => void;
}) {
  const t = idea.triage;
  const [confirm, setConfirm] = useState<"classify" | "triage" | null>(null);
  const changedSection = t?.suggested_section && t.suggested_section !== idea.section ? t.suggested_section : null;
  const changedType = t?.suggested_type && t.suggested_type !== idea.type ? t.suggested_type : null;
  const changes = [changedSection ? `раздел: ${IDEA_SECTION[idea.section]} → ${IDEA_SECTION[changedSection]}` : "", changedType ? `тип: ${IDEA_TYPE[idea.type]} → ${IDEA_TYPE[changedType]}` : ""].filter(Boolean).join("; ");
  const act = async (reason: string) => {
    try {
      const result = await api<IdeaDetail>(`/admin/ideas/${encodeURIComponent(idea.id)}/${confirm}`, { method: "POST", body: confirm === "classify" ? { ...(changedSection ? { section: changedSection } : {}), ...(changedType ? { type: changedType } : {}), reason } : { reason } });
      onDone(confirm === "classify" ? "Раздел и тип обновлены, изменение записано в журнал. Автору ничего не отправлено." : result.triage?.status === "failed" ? "Повторный разбор завершился ошибкой. Идея остаётся в очереди." : "Разбор обновлён. Решение по идее принимает человек.", confirm === "triage" && result.triage?.status === "failed");
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) throw new Error("Разбор уже идёт. Обновите карточку через несколько секунд.", { cause: e });
      throw e;
    }
  };
  return (
    <section aria-label="Разбор агентом">
      <Card title="Разбор агентом">
        <p className="mb-3 text-xs text-muted">Черновик подготовлен ИИ-агентом, проверяет человек. Агент не меняет статус, раздел, тип и не отправляет ответ.</p>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <Badge tone={t?.status === "failed" ? "warning" : t?.status === "ok" ? "success" : "neutral"}>{t ? STATUS[t.status] : "Разбора пока нет"}</Badge>
          {editable && <Button size="sm" disabled={t?.status === "pending"} onClick={() => setConfirm("triage")}><RefreshCw className={`h-3.5 w-3.5 ${t?.status === "pending" ? "animate-spin" : ""}`} />Разобрать заново</Button>}
        </div>
        {!t && <p className="text-sm text-muted">Результата пока нет. С идеей можно работать как обычно.</p>}
        {t?.status === "pending" && <p role="status" className="text-sm text-muted">Локальная модель готовит разбор. Карточка обновится автоматически; решение можно принять без ожидания.</p>}
        {t?.status === "failed" && <div role="status" className="mb-3 rounded-xl bg-warning-soft p-3 text-sm text-ink-2">{errorText(t.error)} Идея остаётся в очереди. Флаги по правилам и кандидаты в дубли доступны ниже — проверьте их вручную.</div>}
        {t?.status === "skipped" && <p className="mb-3 text-sm text-muted">Автоматический разбор пропущен. При необходимости запустите его вручную.</p>}
        {t?.summary && <p className="mb-4 whitespace-pre-wrap break-words text-sm text-ink">{t.summary}</p>}
        {(idea.restricted || !!t?.flags.length) && <div className="mb-4 space-y-2">
          {t?.flags.map((f, index) => <div key={`${f.code}:${index}`} className={`rounded-xl border p-3 ${f.code === "lrd" ? "border-danger/20 bg-danger-soft" : "border-warning/20 bg-warning-soft"}`}>
            <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-medium text-ink">{FLAGS[f.code]?.[0] ?? f.code}</span><span className="text-xs text-muted">{f.source === "rules" ? "По правилам" : "По оценке модели"}</span></div>
            <p className="mt-1 break-words text-sm text-ink-2">{f.detail}</p><p className="mt-1 text-xs text-muted">{FLAGS[f.code]?.[1]}</p>
          </div>)}
          {idea.restricted && !t?.flags.some((f) => f.code === "lrd") && <p className="text-sm text-danger">Ограниченная публикация: идея не попадёт на будущую публичную доску.</p>}
        </div>}
        {t?.status === "ok" && (t.suggested_section || t.suggested_type) && <div className="mb-4 rounded-xl border border-line p-3">
          <h3 className="text-sm font-medium text-ink">Предложенные раздел и тип</h3>
          <dl className="my-2 grid gap-2 text-sm sm:grid-cols-2"><div><dt className="text-xs text-muted">Раздел</dt><dd className="mt-0.5">{t.suggested_section ? IDEA_SECTION[t.suggested_section] : "Не предложен"}</dd></div><div><dt className="text-xs text-muted">Тип</dt><dd className="mt-0.5">{t.suggested_type ? IDEA_TYPE[t.suggested_type] : "Не предложен"}</dd></div></dl>
          {editable && <Button size="sm" disabled={!changedSection && !changedType} onClick={() => setConfirm("classify")}>Применить</Button>}
          {!changedSection && !changedType && <p className="mt-2 text-xs text-muted">Совпадает с текущими разделом и типом.</p>}
        </div>}
        {!!t?.duplicates.length && <div className="mb-4">
          <h3 className="mb-2 text-sm font-medium text-ink">Возможные дубли</h3>
          <ul className="divide-y divide-line">{t.duplicates.map((r) => <li key={r.id} className="flex flex-wrap items-start gap-2 py-2">
            <div className="min-w-0 flex-1 basis-52"><Link to={`/ideas/${r.id}`} className="break-words text-sm font-medium text-ink hover:text-accent-text">№{r.number} {r.title}</Link><div className="mt-1 flex flex-wrap gap-2 text-xs text-muted"><span>{r.is_duplicate === true ? "Модель: возможный дубль" : r.is_duplicate === false ? "Модель: не дубль" : "Без заключения модели"}</span>{r.score != null && <span>Сходство {Math.round(r.score * 100)}%</span>}</div></div>
            {mayMerge && <Button size="sm" disabled={!canBeMergeTarget(r.status)} onClick={() => onMerge(r)}><Layers className="h-3.5 w-3.5" />Объединить</Button>}
          </li>)}</ul>
        </div>}
        {t?.status === "ok" && t.draft_reply && <div className="mb-4 rounded-xl border border-accent/20 bg-accent-soft p-3">
          <h3 className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-ink"><Bot className="h-4 w-4" />Черновик ответа{t.draft_lang ? ` · ${LANG_NAME[t.draft_lang]}` : ""}</h3>
          <p className="my-2 whitespace-pre-wrap break-words text-sm text-ink-2">{t.draft_reply}</p>
          {mayReply && <Button size="sm" onClick={() => onDraft(t.draft_reply!, t.draft_lang ?? idea.lang ?? "ru")}>Подставить в ответ</Button>}
          <p className="mt-2 text-xs text-muted">Только заполнит поле решения, заменив его текст. Проверьте и отправьте ответ вручную.</p>
        </div>}
        {t && <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-line pt-3 text-xs text-muted"><span>{t.manual ? "Повторный разбор" : "Авторазбор"} · {fmtDateTime(t.created_at)}</span>{t.model && <span className="break-all">Модель: {t.model}</span>}{t.duration_ms != null && <span>{(t.duration_ms / 1000).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} с</span>}{t.confidence != null && <span>Уверенность: {Math.round(t.confidence * 100)}%</span>}</div>}
        {!!idea.triage_history?.length && <details className="mt-3 text-xs text-muted"><summary className="cursor-pointer">Предыдущие разборы · {idea.triage_history.length}</summary><ul className="mt-2 space-y-2">{idea.triage_history.map((h) => <li key={h.id} className="rounded-lg border border-line p-2"><div>{fmtDateTime(h.created_at)} · {STATUS[h.status]}</div>{h.summary && <p className="mt-1 whitespace-pre-wrap break-words">{h.summary}</p>}</li>)}</ul></details>}
      </Card>
      {confirm && <ReasonModal title={confirm === "classify" ? "Применить раздел и тип" : "Разобрать идею заново"} description={confirm === "classify" ? `Будет изменено: ${changes}. Статус и ответ не изменятся, автор не получит уведомление.` : "Идея будет повторно разобрана локальной моделью. Это может занять до минуты. Статус, раздел, тип и ответ не изменятся."} confirmLabel={confirm === "classify" ? "Применить" : "Запустить разбор"} onSubmit={act} onClose={() => setConfirm(null)} />}
    </section>
  );
}
