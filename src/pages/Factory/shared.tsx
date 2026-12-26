import { useRef, useState } from "react";
import { Clock, Download, FileText, Trash2, Upload } from "lucide-react";
import { t } from "../../i18n/i18n";
import { downloadOrgFile, fmtDate, isStaleExtract, todayIso } from "./util";
import { errorDetail, useDeleteOrgFileMutation, useUploadOrgFileMutation } from "../../api/repository/FactoryApi";
import type { Org, OrgFileKind, OrgStatus } from "../../types/apiTypes/FactoryTypes";
import { FILE_ACCEPT, FILE_KIND, MAX_FILE_MB, ORG_STATUS, factoryErrorText, fileSize } from "./factory";
import { Btn, Notice, Pill, Select, TextInput } from "./ui";

export function StatusPill({ status }: { status: OrgStatus }) {
  const s = ORG_STATUS[status] ?? ORG_STATUS.draft;
  return <Pill tone={s.tone}>{t(s.label)}</Pill>;
}

/** Баннер статуса проверки: срок, причина, комментарий и пункт правил */
export function StatusBanner({ org, onFix }: { org: Org; onFix?: () => void }) {
  const r = org.status_reason;
  const reason = r && (r.text || r.comment) && (
    <div className="space-y-1">
      {r.text && <p className="font-medium text-ink">{r.text}</p>}
      {r.comment && <p className="whitespace-pre-wrap break-words">{r.comment}</p>}
      {r.rule_ref && <p className="text-xs text-muted">{t("Основание")}: {r.rule_ref}</p>}
    </div>
  );
  switch (org.status) {
    case "draft":
      return (
        <Notice tone="info" title={t("Заявка ещё не отправлена")} actions={onFix && <Btn variant="primary" size="sm" onClick={onFix}>{t("Продолжить заявку")}</Btn>}>
          {t("Заполните данные компании, реквизиты, выписку и паспорт возможностей, примите правила и отправьте заявку на проверку.")}
        </Notice>
      );
    case "submitted":
      return (
        <Notice tone="info" title={t("Заявка на проверке")}>
          <p>{t("Платформа проверяет юрлицо, санкционные списки, реквизиты и документы. Срок — 3 рабочих дня.")}</p>
          {org.due_at && (
            <p className="mt-1 inline-flex items-center gap-1.5 text-ink">
              <Clock className="h-4 w-4 text-accent" strokeWidth={1.8} />
              {t("Ответ до {date}", { date: fmtDate(org.due_at) })}
            </p>
          )}
        </Notice>
      );
    case "changes_requested":
      return (
        <Notice tone="warning" title={t("Нужны исправления")} actions={onFix && <Btn variant="primary" size="sm" onClick={onFix}>{t("Исправить и отправить")}</Btn>}>
          {reason || t("Платформа попросила уточнить данные заявки.")}
        </Notice>
      );
    case "approved":
      return (
        <Notice tone="success" title={t("Организация проверена")}>
          <p>{t("Проверка пройдена {date}. Запросы цен по технологиям из паспорта начнут приходить после запуска заказов.", { date: fmtDate(org.verified_at) })}</p>
          {org.requisites_pending && <p className="mt-1 text-warning">{t("Новые реквизиты ждут проверки: счета и выплаты по ним пока не готовятся.")}</p>}
        </Notice>
      );
    case "rejected":
      return (
        <Notice tone="danger" title={t("Заявка отклонена")}>
          {reason}
          <p className="mt-2">{t("Чтобы подать заявку снова, создайте новую.")}</p>
        </Notice>
      );
    case "suspended":
      return (
        <Notice tone="danger" title={t("Организация отключена")}>
          {reason}
          <p className="mt-2">{t("Новые запросы не приходят. Текущие заказы ведёт менеджер Фабрики.")}</p>
        </Notice>
      );
    case "closing":
      return (
        <Notice tone="warning" title={t("Выход запрошен")}>
          {reason}
          <p className={reason ? "mt-2" : undefined}>
            {t("Изменения заблокированы. Данные организации будут удалены {date}.", { date: fmtDate(org.data_purge_due_at) })}
          </p>
        </Notice>
      );
    case "closed":
      return (
        <Notice tone="danger" title={t("Организация закрыта")}>
          {reason}
          <p className={reason ? "mt-2" : undefined}>{t("Чтобы снова работать с платформой, подайте новую заявку.")}</p>
        </Notice>
      );
  }
}

const UPLOAD_KINDS: OrgFileKind[] = ["egrul_extract", "charter", "certificate", "qualification", "power_of_attorney", "other"];

/** Документы организации: список, загрузка с видом и датой выписки, удаление */
export function DocumentsBlock({ org, compact }: { org: Org; compact?: boolean }) {
  const canUpload = org.available_actions.includes("upload_files");
  const canDelete = org.available_actions.includes("delete_files");
  const [kind, setKind] = useState<OrgFileKind>(org.files.some((f) => f.kind === "egrul_extract") ? "certificate" : "egrul_extract");
  const [docDate, setDocDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [upload, { isLoading }] = useUploadOrgFileMutation();
  const [remove] = useDeleteOrgFileMutation();

  const needDate = kind === "egrul_extract";

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (file.size > MAX_FILE_MB * 1024 * 1024) return setError(factoryErrorText("file_too_large"));
    if (needDate && !docDate) return setError(factoryErrorText("doc_date_required"));
    try {
      await upload({ id: org.id, kind, file, doc_date: needDate ? docDate : undefined }).unwrap();
      setDocDate("");
    } catch (e) {
      setError(factoryErrorText(errorDetail(e).code));
    } finally {
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="space-y-4">
      {org.files.length === 0 ? (
        <p className="text-sm text-muted">{t("Документов пока нет.")}</p>
      ) : (
        <ul className="divide-y divide-line/70 overflow-hidden rounded-2xl bg-card ring-1 ring-line/70">
          {org.files.map((f) => (
            <li key={f.id} className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
              <FileText className="h-5 w-5 shrink-0 text-muted" strokeWidth={1.6} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink" title={f.name}>{f.name}</p>
                <p className="text-xs text-muted [overflow-wrap:anywhere]">
                  {t(FILE_KIND[f.kind] ?? f.kind_label ?? f.kind)} · {fileSize(f.size)}
                  {f.doc_date && <> · {t("от {date}", { date: fmtDate(f.doc_date) })}</>}
                  {f.uploaded_by?.staff && <> · {t("загрузил сотрудник платформы")}</>}
                </p>
                {isStaleExtract(f) && <p className="text-xs text-warning">{t("Выписка старше 30 дней — загрузите свежую")}</p>}
              </div>
              <button type="button" onClick={() => downloadOrgFile(org.id, f).catch(() => setError(t("Не удалось скачать файл.")))} aria-label={t("Скачать")} title={t("Скачать")} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-panel-2 hover:text-ink">
                <Download className="h-4 w-4" />
              </button>
              {canDelete && (
                <button
                  type="button"
                  disabled={busyId === f.id}
                  onClick={async () => {
                    setBusyId(f.id);
                    setError(null);
                    try {
                      await remove({ id: org.id, fileId: f.id }).unwrap();
                    } catch (e) {
                      setError(factoryErrorText(errorDetail(e).code));
                    }
                    setBusyId(null);
                  }}
                  aria-label={t("Удалить")}
                  title={t("Удалить")}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-danger-soft hover:text-danger disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {canUpload && (
        <div className={`grid gap-3 ${compact ? "" : "sm:grid-cols-[1fr_200px_auto]"} sm:items-end`}>
          <Select label={t("Вид документа")} value={kind} onChange={(e) => setKind(e.target.value as OrgFileKind)}>
            {UPLOAD_KINDS.map((k) => (
              <option key={k} value={k}>{t(FILE_KIND[k])}</option>
            ))}
          </Select>
          {needDate ? (
            <TextInput label={t("Дата выписки")} type="date" max={todayIso()} value={docDate} onChange={(e) => setDocDate(e.target.value)} required />
          ) : (
            !compact && <div className="hidden sm:block" />
          )}
          <div>
            <input ref={input} type="file" accept={FILE_ACCEPT} className="sr-only" tabIndex={-1} aria-label={t("Загрузить файл")} id={`upload-${org.id}`} onChange={(e) => pick(e.target.files?.[0])} />
            <Btn variant="primary" disabled={isLoading} onClick={() => input.current?.click()} className="w-full sm:w-auto">
              <Upload className="h-4 w-4" />
              {isLoading ? t("Загружаем…") : t("Загрузить файл")}
            </Btn>
          </div>
        </div>
      )}
      {canUpload && <p className="text-xs text-muted">{t("PDF, PNG или JPG до 25 МБ. Выписка ЕГРЮЛ / ЕГРИП — не старше 30 дней; доверенность — если заявку подаёт не руководитель.")}</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  );
}
