import { useRef, useState } from "react";
import { RotateCw } from "lucide-react";
import { t } from "../i18n/i18n";
import type { UserFile } from "../types/apiTypes/UserFilesTypes";
import { useDialogFocus } from "../components/useDialogFocus";

/** Текст подтверждения с правильной формой «значение / значения / значений» */
function confirmText(n: number) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return t("У файла {n} подтверждённое значение, после перечитывания его нужно будет подтвердить заново. Перечитать?", { n });
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return t("У файла {n} подтверждённых значения, после перечитывания их нужно будет подтвердить заново. Перечитать?", { n });
  return t("У файла {n} подтверждённых значений, после перечитывания их нужно будет подтвердить заново. Перечитать?", { n });
}

type Props = { file: UserFile; confirmed: number; onCancel: () => void; onConfirm: () => Promise<string | null> };

/** «Перечитать файл?» — сервер ответил 409 confirmed_values: перечитывание сбросит подтверждённые значения (zapusk #103) */
export default function RereadFileModal({ file, confirmed, onCancel, onConfirm }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = async () => {
    setBusy(true);
    setError(null);
    const failed = await onConfirm();
    setBusy(false);
    if (failed) setError(failed);
  };
  const dialog = useRef<HTMLDivElement>(null);
  // Фокус внутри окна, Tab по кругу, Escape — «Отмена» (не во время запроса), при закрытии фокус возвращается
  useDialogFocus(dialog, onCancel, !busy);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/35" onClick={busy ? undefined : onCancel} />
      <div ref={dialog} tabIndex={-1} role="alertdialog" aria-modal="true" aria-labelledby="reread-file-title" aria-describedby="reread-file-text" data-reread-dialog
        className="relative w-full max-w-sm rounded-3xl bg-card p-6 outline-none shadow-[0_24px_64px_rgb(0_0_0/0.18)]">
        <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-warning-soft"><RotateCw className="h-5 w-5 text-warning" strokeWidth={1.8} /></div>
        <h2 id="reread-file-title" className="mb-1 text-xl font-medium tracking-tight text-ink">{t("Перечитать файл?")}</h2>
        <p className="mb-2 text-sm font-medium text-ink-2 [overflow-wrap:anywhere]">{file.name}</p>
        <p id="reread-file-text" className="mb-6 text-sm leading-relaxed text-muted">{confirmText(confirmed)}</p>
        {error && <p role="alert" data-reread-error className="-mt-3 mb-4 text-sm text-danger">{error}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} disabled={busy} className="flex-1 rounded-full bg-panel-2 py-3 text-sm font-medium text-ink transition-colors hover:bg-panel-3 disabled:opacity-60">{t("Отмена")}</button>
          <button type="button" data-confirm-reread onClick={confirm} disabled={busy} autoFocus className="flex-1 rounded-full bg-accent-strong py-3 text-sm font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active disabled:opacity-60">
            {busy ? t("Перечитываем…") : t("Перечитать")}
          </button>
        </div>
      </div>
    </div>
  );
}
