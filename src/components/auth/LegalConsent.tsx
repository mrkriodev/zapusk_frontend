import { withDocLinks } from "./legalLinks";

const checkbox = "mt-0.5 h-4 w-4 shrink-0 cursor-pointer disabled:cursor-not-allowed rounded accent-[var(--color-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

type Props = {
  terms: boolean;
  pdn: boolean;
  onTerms: (v: boolean) => void;
  onPdn: (v: boolean) => void;
  /** После попытки отправить без согласий: неотмеченные помечаются aria-invalid */
  invalid?: boolean;
  disabled?: boolean;
  className?: string;
  /** Какие отметки показать (по умолчанию обе): окно повторного принятия просит только то, что в legal_reaccept */
  show?: { terms?: boolean; pdn?: boolean };
};

/** Две отметки согласий: регистрация (AuthDialog), а также окно повторного принятия при новой редакции документов
 *  (legal_reaccept_required) — тот же компонент. Вся подпись кликабельна, ссылки открывают документ в новой вкладке. */
export function LegalConsentFields({ terms, pdn, onTerms, onPdn, invalid = false, disabled = false, className = "", show }: Props) {
  const showTerms = show?.terms ?? true;
  const showPdn = show?.pdn ?? true;
  const label = `flex items-start gap-2.5 text-[13px] leading-relaxed text-ink-2 ${disabled ? "" : "cursor-pointer"}`;
  return (
    <div className={`space-y-3 ${disabled ? "opacity-50" : ""} ${className}`}>
      {showTerms && <label className={label} data-testid="consent-terms">
        <input type="checkbox" disabled={disabled} aria-invalid={(invalid && !terms) || undefined} checked={terms} onChange={(e) => onTerms(e.target.checked)} className={checkbox} />
        <span>
          {withDocLinks("Принимаю условия {terms}, {license} и {aup}", {
            terms: ["terms", "Пользовательского соглашения"],
            license: ["license", "Лицензионных условий"],
            aup: ["aup", "Политики допустимого использования"],
          })}
        </span>
      </label>}
      {showPdn && <label className={label} data-testid="consent-pdn">
        <input type="checkbox" disabled={disabled} aria-invalid={(invalid && !pdn) || undefined} checked={pdn} onChange={(e) => onPdn(e.target.checked)} className={checkbox} />
        <span>
          {withDocLinks("Даю {consent} на условиях {privacy}", {
            consent: ["consent", "согласие на обработку персональных данных"],
            privacy: ["privacy", "Политики обработки персональных данных"],
          })}
        </span>
      </label>}
    </div>
  );
}
