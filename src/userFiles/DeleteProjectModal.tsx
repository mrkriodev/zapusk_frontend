import { useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { getLang, t } from "../i18n/i18n";
import type { Project } from "../types/apiTypes/UserFilesTypes";
import { useDialogFocus } from "../components/useDialogFocus";

/** «В проекте N файлов, удалить вместе с ними?» с правильной формой «файл / файла / файлов» */
function confirmText(n: number) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return t("В проекте {n} файл, удалить вместе с ним?", { n });
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return t("В проекте {n} файла, удалить вместе с ними?", { n });
  return t("В проекте {n} файлов, удалить вместе с ними?", { n });
}

type Props = { project: Project; files: number; onCancel: () => void; onConfirm: () => Promise<string | null> };

/** Сервер ответил 409 project_not_empty: подтверждение удаления проекта вместе с файлами (повтор с ?cascade=files) */
export default function DeleteProjectModal({ project, files, onCancel, onConfirm }: Props) {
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
      <div ref={dialog} tabIndex={-1} role="alertdialog" aria-modal="true" aria-labelledby="delete-project-title" aria-describedby="delete-project-text" data-delete-project-dialog
        className="relative w-full max-w-sm rounded-3xl bg-card p-6 outline-none shadow-[0_24px_64px_rgb(0_0_0/0.18)]">
        <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-danger-soft"><Trash2 className="h-5 w-5 text-danger" strokeWidth={1.8} /></div>
        <h2 id="delete-project-title" className="mb-1 text-xl font-medium tracking-tight text-ink">{t("Удалить проект?")}</h2>
        <p className="mb-2 text-sm font-medium text-ink-2 [overflow-wrap:anywhere]">{project.title}</p>
        <p id="delete-project-text" className="mb-6 text-sm leading-relaxed text-muted">
          {confirmText(files)}{getLang() === "zh" ? "" : " "}{t("Файлы удалятся безвозвратно вместе с фрагментами из поиска и подтверждёнными значениями.")}
        </p>
        {error && <p role="alert" data-delete-project-error className="-mt-3 mb-4 text-sm text-danger">{error}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} disabled={busy} className="flex-1 rounded-full bg-panel-2 py-3 text-sm font-medium text-ink transition-colors hover:bg-panel-3 disabled:opacity-60">{t("Отмена")}</button>
          <button type="button" data-confirm-delete-project onClick={confirm} disabled={busy} autoFocus className="flex-1 rounded-full bg-danger-strong py-3 text-sm font-medium text-white transition-colors enabled:hover:bg-danger-strong-hover enabled:active:bg-danger-strong-active disabled:opacity-60">
            {busy ? t("Удаление…") : t("Удалить")}
          </button>
        </div>
      </div>
    </div>
  );
}
