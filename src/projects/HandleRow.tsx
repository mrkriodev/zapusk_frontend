import { useState, type FormEvent } from "react";
import { AtSign, Check, Pencil, X } from "lucide-react";
import { authStore, type AccountUser } from "../auth/authStore";
import { useChangeMyHandleMutation } from "../api/repository/ProjectsApi";
import { HANDLE_RE, errorText, fmtDate, normHandle } from "./roles";
import { t } from "../i18n/i18n";

/** @id в профиле (9.6.1): по нему приглашают в проекты. Сменить можно один раз, старый 90 дней ведёт на новый. */
export default function HandleRow({ user }: { user: AccountUser }) {
  const [change, { isLoading }] = useChangeMyHandleMutation();
  const [editing, setEditing] = useState(false);
  const [askConfirm, setAskConfirm] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  if (!user.handle) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const value = normHandle(draft);
    if (!HANDLE_RE.test(value)) return setError(t("От 3 до 20 символов: латинские буквы, цифры и «_»."));
    if (value === user.handle) return setEditing(false);
    // Смена одноразовая — сначала подтверждение
    if (!askConfirm) return setAskConfirm(true);
    try {
      const res = await change(value).unwrap();
      authStore.setUser({ ...user, handle: res.handle, handle_change_available: res.handle_change_available });
      setNotice(t("@id изменён. До {date} старый @{old} тоже ведёт к вам.", { date: fmtDate(res.redirect_until), old: res.previous }));
      setEditing(false);
      setAskConfirm(false);
    } catch (err) {
      setError(errorText(err, "Не удалось сохранить. Попробуйте ещё раз."));
      setAskConfirm(false);
    }
  };

  if (editing) {
    return (
      <form noValidate onSubmit={(e) => void submit(e)} data-testid="handle-form" className="mt-1.5 flex flex-wrap items-center gap-2">
        <span className="relative w-full sm:w-56">
          <AtSign className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
          <input autoFocus value={draft} maxLength={21} aria-label={t("Новый @id")} aria-invalid={Boolean(error)}
            onChange={(e) => { setDraft(e.target.value); setError(null); setAskConfirm(false); }}
            onKeyDown={(e) => { if (e.key === "Escape") setEditing(false); }}
            className="h-9 w-full rounded-xl bg-card pl-7 pr-3 text-sm text-ink outline-none ring-1 ring-line-strong focus:ring-2 focus:ring-accent" />
        </span>
        <button type="submit" disabled={isLoading} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-accent-strong px-4 text-sm font-medium text-white enabled:hover:bg-accent-strong-hover">
          <Check className="h-4 w-4" />{askConfirm ? t("Да, сменить") : t("Сохранить")}
        </button>
        <button type="button" onClick={() => { setEditing(false); setAskConfirm(false); }} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm text-ink-2 ring-1 ring-line-strong hover:bg-panel-3">
          <X className="h-4 w-4" />{t("Отмена")}
        </button>
        {askConfirm && <p role="alert" className="w-full text-xs text-warning">{t("@id меняется только один раз. Сменить на @{handle}?", { handle: normHandle(draft) })}</p>}
        {error && <p role="alert" className="w-full text-xs text-danger">{error}</p>}
      </form>
    );
  }

  return (
    <>
      <div data-testid="my-handle" className="mt-0.5 flex min-w-0 items-center gap-1">
        <p className="truncate text-sm text-muted" title={t("Ваш @id — по нему вас приглашают в проекты")}>@{user.handle}</p>
        {user.handle_change_available && (
          <button type="button" data-edit="handle" onClick={() => { setDraft(user.handle ?? ""); setNotice(null); setEditing(true); }}
            aria-label={t("Сменить @id (один раз)")} title={t("Сменить @id (один раз)")}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted hover:bg-panel-3 hover:text-ink">
            <Pencil className="h-3.5 w-3.5" strokeWidth={1.8} />
          </button>
        )}
      </div>
      {notice && <p role="status" className="mt-1 text-xs text-success">{notice}</p>}
    </>
  );
}
