import { useRef } from "react";
import { X } from "lucide-react";
import type { CreateModalProps } from "../../../../../types/UITypes/creatingTypes";
import { t } from "../../../../../i18n/i18n";
import { useDialogFocus } from "../../../../../components/useDialogFocus";

export default function CreateModal({value, onChange, onCancel, onConfirm, guest}: CreateModalProps){
    const dialogRef = useRef<HTMLDivElement>(null);
    useDialogFocus(dialogRef, onCancel);
    return(
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/35"
            onClick={onCancel}
          />
          <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="create-chat-title" className="relative focus:outline-none w-full max-w-md rounded-3xl bg-card p-6 shadow-[0_24px_64px_rgb(0_0_0/0.18)]">
            <button type="button" onClick={onCancel} aria-label={t("Закрыть")} className="absolute right-4 top-4 flex h-7 w-7 items-center justify-center rounded-full bg-ink-2 text-surface transition-colors hover:bg-ink">
              <X className="h-4 w-4" />
            </button>
            <h2 id="create-chat-title" className="mb-5 text-xl font-medium tracking-tight text-ink">{t("Новый объект")}</h2>

            <input
              type="text"
              aria-label={t("Название объекта")}
              value={value}
              autoFocus
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && onConfirm()}
              placeholder={t("Введите название...")}
              aria-describedby={guest ? "create-chat-guest" : undefined}
              className="mb-6 w-full rounded-2xl bg-card px-4 py-3 text-[15px] text-ink ring-1 ring-line placeholder:text-subtle focus:outline-none focus:ring-accent/60"
            />

            {guest && <p id="create-chat-guest" data-guest-create-note className="-mt-3 mb-6 text-sm text-muted">{t("Создавать объекты можно после входа — это бесплатно. Название сохранится, и создание продолжится после входа.")}</p>}

            <div className="flex gap-2">
              <button
                onClick={onCancel}
                className="flex-1 rounded-full bg-panel-2 py-3 text-sm font-medium text-ink transition-colors hover:bg-panel-3"
              >
                {t("Отмена")}
              </button>
              <button
                onClick={onConfirm}
                className="flex-1 rounded-full bg-accent-strong py-3 text-sm font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active"
              >
                {t("Создать")}
              </button>
            </div>
          </div>
        </div>
    )
}
