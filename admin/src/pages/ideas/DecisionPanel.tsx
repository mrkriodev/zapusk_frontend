import { useEffect, useMemo, useState } from "react";
import { Bell, BellOff, Eye, Lock } from "lucide-react";
import { ApiError, api } from "../../api";
import type { IdeaDetail, IdeaLang, IdeaNoticePreview, IdeaTemplate } from "../../types";
import { IDEA_STATUS, LANG_NAME, fillTemplate, nextStatuses, noticePreview, reasonRequired, refreshIdeaCounts, replyRequired, templatesFor } from "../../ideas";
import type { IdeaAction } from "../../ideas";
import { selectCls } from "../../components/selectCls";
import { Button, Card, ConfirmModal, ErrorBox, inputCls } from "../../components/ui";

import type { ReplyDraft } from "./TriagePanel";

type Action = IdeaAction;

const ACTION_LABEL: Record<Action, string> = {
  reply: "Только ответить",
  submitted: "Новая",
  in_review: "На рассмотрение",
  planned: "Принять в план",
  done: "Реализована",
  rejected: "Отклонить",
  merged: "Объединить",
};

const SUBMIT_LABEL: Record<Action, string> = {
  reply: "Отправить ответ",
  submitted: "Сохранить",
  in_review: "Взять на рассмотрение",
  planned: "Принять в план",
  done: "Отметить реализованной",
  rejected: "Отклонить идею",
  merged: "Объединить",
};

const textareaCls =
  "w-full resize-y rounded-xl border border-line-strong bg-card px-3 py-2 text-sm text-ink outline-none placeholder:text-subtle focus:border-accent focus:ring-2 focus:ring-accent/20";

export default function DecisionPanel({ idea, roles, templates, draft, onDone }: { idea: IdeaDetail; roles: string[]; templates: IdeaTemplate[]; draft?: ReplyDraft | null; onDone: (msg: string) => void }) {
  const next = nextStatuses(idea.status, roles, idea.allowed_statuses);
  const closed = idea.status === "merged" || idea.status === "done";
  const [action, setAction] = useState<Action>(() => draft ? "reply" : next.find((n) => n.allowed)?.status ?? "reply");
  const [lang, setLang] = useState<IdeaLang>(draft?.lang ?? idea.lang ?? "ru");
  const [templateId, setTemplateId] = useState("");
  const [reply, setReply] = useState(draft?.text ?? "");
  const [stage, setStage] = useState(idea.planned_stage ?? "");
  const [link, setLink] = useState(idea.done_link ?? "");
  const [notify, setNotify] = useState(true);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const options = useMemo(() => templatesFor(templates, action), [templates, action]);
  const needReply = action === "reply" || replyRequired(action);
  const needReason = action !== "reply" && reasonRequired(idea.status, action);
  const missing = (needReply && !reply.trim()) || (needReason && !reason.trim()) || (action === "planned" && !stage.trim());
  const local = noticePreview(lang, idea.number, action === "reply" ? idea.status : action, reply, { stage, link });
  // Текст уведомления собирает сервер (POST .../notice-preview); пока ждём ответа — локальная сборка
  const previewKey = JSON.stringify({ action, lang, reply: reply.trim(), stage: stage.trim(), link: link.trim() });
  const [server, setServer] = useState<{ key: string; data: IdeaNoticePreview } | null>(null);
  useEffect(() => {
    const p = JSON.parse(previewKey) as { action: string; lang: IdeaLang; reply: string; stage: string; link: string };
    let alive = true;
    const timer = setTimeout(() => {
      api<IdeaNoticePreview>(`/admin/ideas/${encodeURIComponent(idea.id)}/notice-preview`, {
        method: "POST",
        body:
          p.action === "reply"
            ? { kind: "reply", reply: p.reply || undefined, lang: p.lang }
            : { kind: "status", status: p.action, reply: p.reply || undefined, stage: p.stage || undefined, link: p.link || undefined, lang: p.lang },
      })
        .then((data) => alive && setServer({ key: previewKey, data }))
        .catch(() => undefined);
    }, 350);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [previewKey, idea.id]);
  const preview = server?.key === previewKey ? server.data : local;

  const applyTemplate = (id: string, l: IdeaLang = lang) => {
    setTemplateId(id);
    const t = templates.find((x) => String(x.id) === id);
    if (!t) return;
    const text = (l === "en" ? t.text_en : l === "zh" ? t.text_zh : t.text_ru) || t.text_ru;
    setReply(fillTemplate(text, { number: idea.number, title: idea.title }));
  };

  const pick = (a: Action) => {
    setAction(a);
    setTemplateId("");
    setTouched(false);
    setError(null);
  };

  // Отклонение идеи — с отдельным подтверждением (A9)
  const [confirmReject, setConfirmReject] = useState(false);
  const submit = () => {
    setTouched(true);
    if (missing) return;
    if (action === "rejected") return setConfirmReject(true);
    void send();
  };

  const send = async () => {
    setConfirmReject(false);
    setBusy(true);
    setError(null);
    try {
      if (action === "reply") {
        await api(`/admin/ideas/${encodeURIComponent(idea.id)}/reply`, { method: "POST", body: { text: reply.trim() } });
        onDone("Ответ опубликован, автор получит уведомление");
      } else {
        await api(`/admin/ideas/${encodeURIComponent(idea.id)}/status`, {
          method: "POST",
          body: {
            status: action,
            reply: reply.trim() || undefined,
            stage: action === "planned" ? stage.trim() : undefined,
            link: action === "done" && link.trim() ? link.trim() : undefined,
            notify,
            reason: reason.trim() || undefined,
          },
        });
        onDone(`Статус изменён: ${IDEA_STATUS[action][0]}${notify ? ", автор получит уведомление" : ""}`);
      }
      setReply("");
      setReason("");
      setTemplateId("");
      setTouched(false);
      void refreshIdeaCounts();
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 409
          ? "Такой переход статуса сейчас невозможен — обновите карточку"
          : e instanceof ApiError && e.status === 403
            ? "Недостаточно прав: этот статус ставит только суперадминистратор"
            : e instanceof Error
              ? e.message
              : String(e),
      );
    } finally {
      setBusy(false);
    }
  };

  if (closed) {
    return (
      <Card title="Решение">
        <p className="text-sm text-ink-2">
          {idea.status === "done" ? "Идея реализована — решение окончательное." : "Идея объединена с другой — отвечайте в карточке основной идеи."}
        </p>
        {idea.status === "done" && <ReplyOnly idea={idea} templates={templates} draft={draft} onDone={onDone} />}
      </Card>
    );
  }

  const actions: { a: Action; allowed: boolean }[] = [{ a: "reply", allowed: true }, ...next.map((n) => ({ a: n.status as Action, allowed: n.allowed }))];

  return (
    <Card title="Решение">
      <div className="space-y-4">
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium text-ink-2">Действие</legend>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Действие">
            {actions.map(({ a, allowed }) => (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={action === a}
                disabled={!allowed}
                title={allowed ? undefined : "Только суперадминистратор"}
                onClick={() => pick(a)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  action === a ? (a === "rejected" ? "bg-danger-strong text-white" : "bg-ink text-surface") : "bg-card text-ink-2 ring-1 ring-line-strong hover:bg-panel-2"
                }`}
              >
                {!allowed && <Lock className="h-3.5 w-3.5" />}
                {a === "in_review" && idea.status === "rejected" ? "Вернуть на рассмотрение" : a === "in_review" && idea.status === "planned" ? "Вернуть на рассмотрение" : ACTION_LABEL[a]}
              </button>
            ))}
          </div>
          {actions.some((x) => !x.allowed) && <p className="mt-1.5 text-xs text-muted">«Принять в план», «Реализована» и «Отклонить» ставит только суперадминистратор.</p>}
        </fieldset>

        <div className="grid gap-3">
          <label className="block min-w-0">
            <span className="mb-1.5 block text-[13px] font-medium text-ink-2">Язык ответа</span>
            <select
              aria-label="Язык ответа"
              className={`${selectCls} w-full`}
              value={lang}
              onChange={(e) => {
                const l = e.target.value as IdeaLang;
                setLang(l);
                if (templateId) applyTemplate(templateId, l);
              }}
            >
              {(["ru", "en", "zh"] as IdeaLang[]).map((l) => (
                <option key={l} value={l}>
                  {LANG_NAME[l]}
                  {l === (idea.lang ?? "ru") ? " (автор)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="block min-w-0">
            <span className="mb-1.5 block text-[13px] font-medium text-ink-2">Шаблон</span>
            <select aria-label="Шаблон ответа" className={`${selectCls} w-full`} value={templateId} onChange={(e) => applyTemplate(e.target.value)}>
              <option value="">Без шаблона</option>
              {options.map((t) => (
                <option key={t.id} value={String(t.id)}>{t.title_ru || t.code}</option>
              ))}
            </select>
          </label>
        </div>

        {action === "planned" && (
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-medium text-ink-2">Ориентировочный этап (обязательно)</span>
            <input value={stage} onChange={(e) => setStage(e.target.value)} maxLength={120} placeholder="Например: этап 2, I квартал 2027" aria-invalid={touched && !stage.trim()} className={`${inputCls} ${touched && !stage.trim() ? "border-danger" : ""}`} />
          </label>
        )}
        {action === "done" && (
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-medium text-ink-2">Ссылка, где посмотреть (необязательно)</span>
            <input value={link} onChange={(e) => setLink(e.target.value)} maxLength={500} placeholder="https://zapusk.io/…" className={inputCls} />
          </label>
        )}

        <label className="block">
          <span className="mb-1.5 block text-[13px] font-medium text-ink-2">Ответ автору{needReply ? " (обязательно)" : " (необязательно)"}</span>
          <textarea
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            rows={5}
            maxLength={3000}
            placeholder="Текст ответа увидит автор в «Моих идеях»"
            aria-invalid={touched && needReply && !reply.trim()}
            className={`${textareaCls} ${touched && needReply && !reply.trim() ? "border-danger" : ""}`}
          />
          {touched && needReply && !reply.trim() && <span className="mt-1 block text-xs text-danger">Напишите ответ автору</span>}
        </label>

        {action !== "reply" && (
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-medium text-ink-2">Основание для журнала{needReason ? " (обязательно)" : " (необязательно)"}</span>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              placeholder="Видят только администраторы"
              aria-invalid={touched && needReason && !reason.trim()}
              className={`${inputCls} ${touched && needReason && !reason.trim() ? "border-danger" : ""}`}
            />
          </label>
        )}

        {action !== "reply" && (
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]" />
            <span>Уведомить автора о смене статуса</span>
          </label>
        )}

        <div className="rounded-xl border border-line bg-panel p-3" aria-label="Предпросмотр уведомления">
          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted">
            <Eye className="h-3.5 w-3.5" /> Так увидит автор ({LANG_NAME[lang]})
            {action !== "reply" && !notify && (
              <span className="ml-auto inline-flex items-center gap-1 text-warning"><BellOff className="h-3.5 w-3.5" /> без уведомления</span>
            )}
            {(action === "reply" || notify) && <Bell className="ml-auto h-3.5 w-3.5" />}
          </div>
          <div className="text-sm font-medium text-ink">{preview.title}</div>
          <div className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-2">{preview.body || <span className="text-subtle">Без текста ответа</span>}</div>
        </div>

        {error && <ErrorBox error={error} />}
        <div className="flex justify-end">
          <Button variant={action === "rejected" ? "danger" : "primary"} onClick={submit} disabled={busy}>
            {busy ? "Отправка…" : SUBMIT_LABEL[action]}
          </Button>
        </div>
        {confirmReject && (
          <ConfirmModal title={`Отклонить идею №${idea.number}?`} confirmLabel="Отклонить" onConfirm={() => void send()} onClose={() => setConfirmReject(false)}>
            Идея получит статус «Отклонена».{notify ? " Автор получит уведомление с вашим ответом." : " Автор не получит уведомления."} Вернуть идею на рассмотрение сможет только суперадминистратор.
          </ConfirmModal>
        )}
      </div>
    </Card>
  );
}

/** Для реализованной идеи — можно дописать ответ без смены статуса. */
function ReplyOnly({ idea, templates, draft, onDone }: { idea: IdeaDetail; templates: IdeaTemplate[]; draft?: ReplyDraft | null; onDone: (msg: string) => void }) {
  const [text, setText] = useState(draft?.text ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  void templates;
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/ideas/${encodeURIComponent(idea.id)}/reply`, { method: "POST", body: { text: text.trim() } });
      setText("");
      onDone("Ответ опубликован");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-3 space-y-2">
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={3000} placeholder="Дополнить ответ автору" className={textareaCls} />
      {error && <ErrorBox error={error} />}
      <div className="flex justify-end">
        <Button variant="primary" size="sm" disabled={busy || !text.trim()} onClick={send}>Отправить ответ</Button>
      </div>
    </div>
  );
}
