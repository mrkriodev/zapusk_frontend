import { CircleAlert, SlidersHorizontal } from "lucide-react";
import { t } from "../../../../../i18n/i18n";

type ErrorMessageProps = {
  /** Сообщение истории: по нему риски слева находят этот ответ */
  messageId?: string;
  message: string;
  /** T207 (d46): «Исправить параметры» — открыть «Спецификацию»; undefined — кнопки нет */
  onFix?: () => void;
  fixDisabled?: boolean;
};

export default function ErrorMessage({ messageId, message, onFix, fixDisabled = false }: ErrorMessageProps) {
  return (
    <li className="flex justify-start" data-generation-failure data-message-id={messageId}>
      <div role="alert" className="mb-4 flex w-full gap-3 rounded-2xl border border-danger/30 bg-danger-soft px-4 py-3 text-danger">
        <CircleAlert className="mt-0.5 h-[18px] w-[18px] shrink-0 text-danger" strokeWidth={1.8} />
        <div className="min-w-0">
          <p className="mb-0.5 text-sm font-medium text-danger">{t("Ошибка генерации")}</p>
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{message}</p>
          {onFix && (
            <button type="button" onClick={onFix} disabled={fixDisabled}
              className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-card px-4 py-1.5 text-sm font-medium text-ink ring-1 ring-danger/30 transition-colors hover:bg-danger/20 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40">
              <SlidersHorizontal aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />
              {t("Исправить параметры")}
            </button>
          )}
        </div>
      </div>
    </li>
  );
}
