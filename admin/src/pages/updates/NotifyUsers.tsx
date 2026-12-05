import { useState } from "react";
import { Bell, BellRing } from "lucide-react";
import { ApiError, api } from "../../api";
import { fmtDateTime } from "../../format";
import { Card, ConfirmModal } from "../../components/ui";
import { notifiesNow, type UpdateDetail } from "../../updates";

/**
 * T157: «Сообщить пользователям» — запись попадёт в колокольчик пользователей (platform.update).
 * PUT /admin/updates/{id}/notify-users {notify_users} — только superadmin; 422 audience_not_users.
 * Рассылка уходит один раз: при публикации записи audience=users, environment=prod с флагом
 * или сразу при включении флага у уже опубликованной. После рассылки переключатель закрыт.
 */
export default function NotifyUsers({ u, canManage, onChange }: { u: UpdateDetail; canManage: boolean; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const sent = !!u.users_notified_at;
  const on = !!u.notify_users || sent;
  const disabled = !canManage || busy || sent || u.status === "archived";

  const save = async (value: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/updates/${encodeURIComponent(u.id)}/notify-users`, { method: "PUT", body: { notify_users: value } });
      onChange();
    } catch (e) {
      const err = e as ApiError;
      setError(err.code === "audience_not_users" ? "Сообщать можно только о записях для пользователей." : err.status === 403 ? "Включать уведомление может только суперадминистратор." : err.message);
    } finally {
      setBusy(false);
    }
  };
  const toggle = () => {
    if (!on && notifiesNow(u)) setAsk(true);
    else void save(!on);
  };

  let hint: string;
  if (sent) hint = `Пользователям сообщено ${fmtDateTime(u.users_notified_at ?? "")}. Повторно уведомление не отправляется.`;
  else if (u.environment !== "prod") hint = "Уведомление уходит только для записей среды prod — для этой записи не отправится.";
  else if (u.status === "published") hint = on ? "Флаг включён, но уведомление пока не отправлено — обновите страницу." : "Запись уже опубликована: при включении уведомление уйдёт сразу, один раз.";
  else hint = on ? "Уведомление уйдёт один раз — при публикации записи." : "При включении пользователи получат уведомление в колокольчике, когда запись будет опубликована.";

  const Icon = sent ? BellRing : Bell;
  return (
    <div data-testid="notify-users">
      <Card title="Уведомление пользователям">
        <div className="flex items-start gap-3">
          <Icon aria-hidden="true" className={`mt-0.5 h-4 w-4 shrink-0 ${sent ? "text-success" : "text-muted"}`} />
          <div className="min-w-0 flex-1">
            <label className={`flex items-center justify-between gap-3 text-sm font-medium text-ink ${disabled ? "" : "cursor-pointer"}`}>
              <span id={`notify-${u.id}`}>Сообщить пользователям</span>
              <button type="button" role="switch" aria-checked={on} aria-labelledby={`notify-${u.id}`} data-testid="notify-users-switch"
                disabled={disabled} onClick={toggle}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-60 ${on ? "bg-accent-strong" : "bg-line-strong"}`}>
                <span aria-hidden="true" className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${on ? "translate-x-[22px]" : "translate-x-0.5"}`} />
              </button>
            </label>
            <p data-testid="notify-users-hint" className="mt-1.5 text-xs text-muted">{hint}</p>
            {!canManage && !sent && <p className="mt-1 text-xs text-muted">Включает суперадминистратор.</p>}
            {error && <p role="alert" data-testid="notify-users-error" className="mt-1.5 text-xs text-danger">{error}</p>}
          </div>
        </div>
      </Card>
      {ask && (
        <ConfirmModal title="Сообщить пользователям сейчас?" confirmLabel="Сообщить" onClose={() => setAsk(false)} onConfirm={() => { setAsk(false); void save(true); }}>
          Запись уже опубликована — уведомление получат все пользователи сразу. Отменить рассылку нельзя, повторно она не уходит.
        </ConfirmModal>
      )}
    </div>
  );
}
