import { useEffect, useMemo, useState } from "react";
import { Bell, ChevronDown, ChevronRight, Send } from "lucide-react";
import { ApiError, api } from "../../api";
import type { Decision, ExportClass, FieldKey, ListingDetail, ModerationReason, NoticePreview } from "../../types";
import { DECISIONS, EXPORT_CLASSES, FIELD_KEYS, FIELD_LABEL, LANG_LABEL, notificationPreview, reasonText } from "../../moderation";
import { Button, Card, ConfirmModal, ErrorBox, inputCls } from "../../components/ui";

const textareaCls =
  "w-full resize-y rounded-xl border border-line-strong bg-card px-3 py-2 text-sm text-ink outline-none placeholder:text-subtle focus:border-accent focus:ring-2 focus:ring-accent/20";

const DECISION_STYLE: Record<Decision, string> = {
  publish: "peer-checked:bg-success-soft peer-checked:text-success peer-checked:ring-success/50",
  changes: "peer-checked:bg-warning-soft peer-checked:text-warning peer-checked:ring-warning/50",
  reject: "peer-checked:bg-danger-soft peer-checked:text-danger peer-checked:ring-danger/50",
  export_review: "peer-checked:bg-accent-soft peer-checked:text-accent-text peer-checked:ring-accent/50",
};

/** Какие причины подходят решению (по kind из справочника). */
const ERRORS: Record<string, string> = {
  reason_required: "Выберите хотя бы одну причину из справочника",
  invalid_reason: "Причина выключена или не подходит к решению — обновите страницу",
  invalid_field_comments: "Недопустимые поля в комментариях к карточке",
  export_class_required: "Укажите экспортный класс",
  invalid_export_class: "Неизвестный экспортный класс",
  export_class_forbidden: "Для класса «Запрещено» допустимо только «Отклонить»",
  export_review_required: "Заявка в экспортном контроле: решение принимает экспортный контроль или суперадминистратор",
  already_in_export_review: "Заявка уже передана в экспортный контроль",
  listing_assigned: "Заявку проверяет другой модератор",
  invalid_status: "Заявка уже не на проверке — обновите страницу",
};

const fits = (r: ModerationReason, d: Decision) => r.active && (d === "export_review" || r.kind === "both" || r.kind === d);

export default function DecisionPanel({
  listing,
  reasons,
  roles,
  onDone,
}: {
  listing: ListingDetail;
  reasons: ModerationReason[];
  roles: readonly string[];
  onDone: (message: string) => void;
}) {
  const isExportOnly = roles.includes("export_control") && !roles.includes("superadmin") && !roles.includes("moderator");
  const showExportClass = listing.export_review && (roles.includes("export_control") || roles.includes("superadmin"));
  const exportRequired = showExportClass;

  const [decision, setDecision] = useState<Decision | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const [fields, setFields] = useState<Partial<Record<FieldKey, string>>>({});
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const [exportClass, setExportClass] = useState<ExportClass | "">(listing.export_class ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const options: Decision[] = useMemo(() => {
    const all: Decision[] = ["publish", "changes", "reject"];
    if (!listing.export_review && !isExportOnly) all.push("export_review");
    if (exportClass === "forbidden") return ["reject"];
    return all;
  }, [listing.export_review, isExportOnly, exportClass]);

  const available = decision ? reasons.filter((r) => fits(r, decision)).sort((a, b) => a.sort - b.sort) : [];
  const picked = available.filter((r) => codes.includes(r.code));
  const needReason = decision === "changes" || decision === "reject" || decision === "export_review";
  const problems: string[] = [];
  if (!decision) problems.push("Выберите решение");
  if (needReason && picked.length === 0) problems.push("Выберите хотя бы одну причину из справочника");
  if (exportRequired && !exportClass) problems.push("Укажите экспортный класс");
  if (exportClass === "forbidden" && decision && decision !== "reject") problems.push("Для класса «Запрещено» допустимо только «Отклонить»");

  const choose = (d: Decision) => {
    setDecision(d);
    setTouched(false);
    setError(null);
    // Причины, не подходящие новому решению, снимаем
    setCodes((c) => c.filter((code) => reasons.some((r) => r.code === code && fits(r, d))));
  };

  // Предпросмотр: точный текст от сервера (notice-preview), пока он не пришёл — локальный шаблон.
  const local =
    decision && decision !== "export_review"
      ? notificationPreview({ decision, lang: listing.current.lang, title: listing.current.title, reasons: picked, comment, fieldComments: decision === "publish" ? {} : fields })
      : null;
  const codesKey = picked.map((r) => r.code).join(",");
  const [server, setServer] = useState<{ key: string; p: NoticePreview } | null>(null);
  const previewKey = `${decision}|${codesKey}|${comment.trim()}`;
  useEffect(() => {
    if (!decision || decision === "export_review") return;
    const ctrl = { cancelled: false };
    const t = setTimeout(() => {
      api<NoticePreview>(`/admin/moderation/listings/${encodeURIComponent(listing.id)}/notice-preview`, {
        method: "POST",
        body: { decision, reason_codes: codesKey ? codesKey.split(",") : [], comment: comment.trim() },
      })
        .then((p) => !ctrl.cancelled && setServer({ key: previewKey, p }))
        .catch(() => undefined);
    }, 350);
    return () => {
      ctrl.cancelled = true;
      clearTimeout(t);
    };
  }, [decision, codesKey, comment, listing.id, previewKey]);
  const exact = server && server.key === previewKey ? server.p : null;
  const preview = local ? (exact ? { title: exact.title, body: exact.body, link: exact.link } : local) : null;

  // Отклонение заявки — с отдельным подтверждением (A9)
  const [confirmReject, setConfirmReject] = useState(false);
  const submit = () => {
    setTouched(true);
    if (problems.length || !decision) return;
    if (decision === "reject") return setConfirmReject(true);
    void send();
  };

  const send = async () => {
    setConfirmReject(false);
    if (!decision) return;
    setBusy(true);
    setError(null);
    try {
      const fc = Object.fromEntries(Object.entries(fields).filter(([, v]) => v?.trim()).map(([k, v]) => [k, v!.trim()]));
      await api(`/admin/moderation/listings/${encodeURIComponent(listing.id)}/decision`, {
        method: "POST",
        body: {
          decision,
          reason_codes: picked.map((r) => r.code),
          comment: comment.trim(),
          field_comments: decision === "publish" ? {} : fc,
          ...(exportClass && showExportClass ? { export_class: exportClass } : {}),
        },
      });
      onDone(
        decision === "export_review"
          ? "Заявка передана в экспортный контроль"
          : decision === "publish"
            ? "Модель опубликована, автор получил уведомление"
            : decision === "changes"
              ? "Заявка отправлена на доработку, автор получил уведомление"
              : "Заявка отклонена, автор получил уведомление",
      );
    } catch (e) {
      setError(e instanceof ApiError && e.code && ERRORS[e.code] ? ERRORS[e.code] : e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Card title="Решение" bodyClassName="space-y-5 p-4 sm:p-5">
      {showExportClass && (
        <fieldset>
          <legend className="mb-2 text-[13px] font-medium text-ink-2">Экспортный класс{exportRequired ? " (обязательно)" : ""}</legend>
          <div className="grid grid-cols-2 gap-2">
            {EXPORT_CLASSES.map((c) => (
              <label key={c.id} className="cursor-pointer">
                <input type="radio" name="export_class" className="peer sr-only" checked={exportClass === c.id} onChange={() => { setExportClass(c.id); if (c.id === "forbidden") choose("reject"); }} />
                <span className={`block rounded-xl px-3 py-2 ring-1 ring-line-strong transition-colors hover:bg-panel peer-checked:ring-2 peer-focus-visible:outline-2 peer-focus-visible:outline-accent ${c.id === "forbidden" ? "peer-checked:bg-danger-soft peer-checked:ring-danger/60" : "peer-checked:bg-accent-soft peer-checked:ring-accent/60"}`}>
                  <span className="block text-sm font-medium text-ink">{c.label}</span>
                  <span className="block text-xs text-muted">{c.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <fieldset>
        <legend className="mb-2 text-[13px] font-medium text-ink-2">Решение</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
          {options.map((d) => (
            <label key={d} className="cursor-pointer">
              <input type="radio" name="decision" className="peer sr-only" checked={decision === d} onChange={() => choose(d)} />
              <span className={`flex min-h-10 items-center justify-center rounded-full px-3 py-2 text-center text-sm font-medium text-ink ring-1 ring-line-strong transition-colors hover:bg-panel peer-checked:ring-2 peer-focus-visible:outline-2 peer-focus-visible:outline-accent ${DECISION_STYLE[d]}`}>
                {DECISIONS[d]}
              </span>
            </label>
          ))}
        </div>
        {decision === "export_review" && <p className="mt-2 text-xs text-muted">Заявка останется на проверке; экспортный класс утвердит роль «Экспортный контроль». Автор уведомление не получает.</p>}
      </fieldset>

      {decision && (decision !== "publish" || available.length > 0) && (
        <fieldset>
          <legend className="mb-2 text-[13px] font-medium text-ink-2">
            Причины {needReason ? "(хотя бы одна)" : "(необязательно)"}
          </legend>
          {available.length === 0 ? (
            <p className="text-sm text-muted">В справочнике нет подходящих причин</p>
          ) : (
            <ul className="space-y-1.5">
              {available.map((r) => (
                <li key={r.code}>
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl px-2 py-1.5 hover:bg-panel">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-accent)]"
                      checked={codes.includes(r.code)}
                      onChange={(e) => setCodes((c) => (e.target.checked ? [...c, r.code] : c.filter((x) => x !== r.code)))}
                    />
                    <span className="min-w-0 text-sm text-ink">
                      {r.text_ru}
                      <span className="ml-1.5 font-mono text-[11px] text-muted">{r.code}{r.rule_ref ? ` · ${r.rule_ref}` : ""}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>
      )}

      {decision && decision !== "publish" && decision !== "export_review" && (
        <div>
          <button type="button" onClick={() => setFieldsOpen((o) => !o)} aria-expanded={fieldsOpen} className="inline-flex items-center gap-1 text-[13px] font-medium text-ink-2 hover:text-ink">
            {fieldsOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            Комментарии к полям карточки
            {Object.values(fields).filter((v) => v?.trim()).length > 0 && <span className="ml-1 rounded-full bg-accent-soft px-1.5 text-[11px] text-accent-text">{Object.values(fields).filter((v) => v?.trim()).length}</span>}
          </button>
          {fieldsOpen && (
            <div className="mt-2 space-y-2">
              {FIELD_KEYS.map((k) => (
                <label key={k} className="block">
                  <span className="mb-1 block text-xs text-muted">{FIELD_LABEL[k]}</span>
                  <input className={inputCls} value={fields[k] ?? ""} maxLength={500} onChange={(e) => setFields((f) => ({ ...f, [k]: e.target.value }))} placeholder="Что исправить в этом поле" />
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      {decision && (
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-medium text-ink-2">Комментарий автору{decision === "export_review" ? " (для экспортного контроля)" : ""}</span>
          <textarea className={textareaCls} rows={3} maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Необязательно. Попадёт в уведомление автору." />
        </label>
      )}

      {preview && (
        <div className="rounded-2xl border border-line bg-panel p-3.5">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted">
            <Bell className="h-3.5 w-3.5" /> Уведомление автору · {LANG_LABEL[listing.current.lang] ?? listing.current.lang}
          </div>
          <div className="rounded-xl bg-card p-3 ring-1 ring-line">
            <div className="text-sm font-semibold text-ink">{preview.title}</div>
            {preview.body && <div className="mt-1.5 whitespace-pre-wrap text-[13px] leading-relaxed text-ink-2">{preview.body}</div>}
            <div className="mt-2 text-xs font-medium text-accent-text">{preview.link} →</div>
          </div>
          {exact && decision !== "publish" && Object.values(fields).some((v) => v?.trim()) && (
            <p className="mt-2 text-[11px] text-muted">Комментарии к полям автор увидит в карточке заявки в «Моих объектах».</p>
          )}
          {listing.current.lang !== "ru" && picked.length > 0 && (
            <p className="mt-2 text-[11px] text-muted">Причины — на языке заявки. По-русски: {picked.map((r) => reasonText(r, "ru")).join("; ")}</p>
          )}
        </div>
      )}

      {touched && problems.length > 0 && (
        <ul role="alert" className="space-y-0.5 text-xs text-danger">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {error && <ErrorBox error={error} />}

      <Button
        variant={decision === "reject" ? "danger" : "primary"}
        className="w-full"
        disabled={busy || !decision}
        onClick={submit}
      >
        <Send className="h-4 w-4" /> {busy ? "Отправка…" : decision ? `${DECISIONS[decision]}` : "Выберите решение"}
      </Button>
      <p className="text-[11px] leading-relaxed text-muted">Решение пишется в журнал и снимает закрепление. Публикует и отклоняет только человек.</p>
      {confirmReject && (
        <ConfirmModal title="Отклонить заявку?" confirmLabel="Отклонить" onConfirm={() => void send()} onClose={() => setConfirmReject(false)}>
          Модель «{listing.current.title}» не будет опубликована, автор получит уведомление с выбранными причинами.
        </ConfirmModal>
      )}
    </Card>
  );
}
