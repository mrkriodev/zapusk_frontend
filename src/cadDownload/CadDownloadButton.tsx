import { useRef, type ReactNode } from "react";
import { t } from "../i18n/i18n";
import { progressLabel, progressPct, useCadDownload, type CadTarget } from "./cadDownloads";

/**
 * Кнопка скачивания файла модели. До первых байтов — «Готовим файл…», дальше «Скачиваем…» с процентом и полоской хода, повторное
 * нажатие ничего не делает (aria-disabled, фокус остаётся на кнопке); ошибка или обрыв — кнопка снова доступна,
 * под ней текст и «Повторить» (после него фокус — снова на кнопке скачивания: «Повторить» исчезает).
 */
export default function CadDownloadButton({ target, className, children, disabled, testId, ariaLabel, errorClassName = "basis-full text-xs" }: {
  target: CadTarget | null;
  className: string;
  /** Содержимое кнопки в покое (значок и подпись) */
  children: ReactNode;
  disabled?: boolean;
  testId?: string;
  ariaLabel?: string;
  errorClassName?: string;
}) {
  const { state, busy, start, dismiss } = useCadDownload(target);
  const pct = progressPct(state);
  const main = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={main} type="button" data-testid={testId} data-cad-download={target?.format} data-download-state={state.phase}
        onClick={() => { if (!busy) start(); }} disabled={disabled || !target}
        aria-disabled={busy || undefined} aria-busy={busy || undefined} aria-label={busy ? undefined : ariaLabel}
        className={`${className} relative overflow-hidden ${busy ? "cursor-progress" : ""}`}>
        {busy ? (
          <>
            <span aria-hidden="true" className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" />
            <span className="tabular-nums">{progressLabel(state)}</span>
            {pct !== null && (
              <span aria-hidden="true" data-download-bar className="absolute inset-x-0 bottom-0 h-0.5 bg-current/20">
                <span className="block h-full bg-current/70 transition-[width] duration-200" style={{ width: `${pct}%` }} />
              </span>
            )}
          </>
        ) : children}
      </button>
      {state.phase === "error" && (
        <span role="alert" data-download-error className={`${errorClassName} inline-flex flex-wrap items-center gap-x-2 text-danger`}>
          <span>{state.message}</span>
          <button type="button" data-download-retry onClick={() => { main.current?.focus(); dismiss(); start(); }}
            className="rounded-full font-medium underline underline-offset-2 hover:no-underline focus-visible:outline-2 focus-visible:outline-accent">
            {t("Повторить")}
          </button>
        </span>
      )}
    </>
  );
}
