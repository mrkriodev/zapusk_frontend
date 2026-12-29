import { useState, type ReactNode } from "react";
import { ApiError } from "../api";
import { Button, ErrorBox, Field, Modal } from "./ui";

/** Подтверждение действия с обязательной причиной (пишется в журнал аудита). */
export default function ReasonModal({
  title,
  description,
  confirmLabel,
  danger,
  hint = "Причина сохраняется в журнале действий администраторов.",
  minLength = 1,
  placeholder = "Например: обращение в поддержку №123",
  extra,
  onSubmit,
  onClose,
}: {
  title: string;
  description?: string;
  confirmLabel: string;
  danger?: boolean;
  hint?: string;
  /** Минимум символов после обрезки пробелов (отзыв токена, удаление сотрудника, сброс 2FA — 3) */
  minLength?: number;
  placeholder?: string;
  /** Доп. поля над причиной (например, выбор режима) */
  extra?: ReactNode;
  onSubmit: (reason: string) => Promise<void>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const empty = !reason.trim();
  const short = !empty && reason.trim().length < minLength;
  const invalid = empty || short;

  const submit = async () => {
    setTouched(true);
    if (invalid) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(reason.trim());
      onClose();
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Отмена</Button>
          <Button variant={danger ? "danger" : "primary"} onClick={submit} disabled={busy}>
            {busy ? "Выполняется…" : confirmLabel}
          </Button>
        </>
      }
    >
      {description && <p className="mb-4 text-sm text-ink-2">{description}</p>}
      {extra}
      <Field label="Причина (обязательно)" hint={hint}>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          onBlur={() => setTouched(true)}
          rows={3}
          maxLength={500}
          aria-invalid={touched && invalid}
          placeholder={placeholder}
          className={`w-full resize-y rounded-xl border bg-card px-3 py-2 text-sm text-ink outline-none placeholder:text-subtle focus:ring-2 focus:ring-accent/20 ${touched && invalid ? "border-danger" : "border-line-strong focus:border-accent"}`}
        />
      </Field>
      {touched && empty && <p className="mt-1 text-xs text-danger">Укажите причину</p>}
      {touched && short && <p className="mt-1 text-xs text-danger">Причина — не короче {minLength} символов</p>}
      {error && (
        <div className="mt-3">
          <ErrorBox error={error} />
        </div>
      )}
    </Modal>
  );
}
