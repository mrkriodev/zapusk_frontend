import { getLang, LANGS, setLang, t } from "../i18n/i18n";
import RailTooltip from "./RailTooltip";

const SHORT: Record<string, string> = { ru: "RU", en: "EN", zh: "中" };

/** Смена языка интерфейса одной кнопкой в шапке: русский → English → 中文 по кругу */
export default function LangButton() {
  const lang = getLang();
  const index = LANGS.findIndex((item) => item.code === lang);
  const current = LANGS[index];
  const next = LANGS[(index + 1) % LANGS.length];
  return (
    <RailTooltip label={t("Язык: {current}. Переключить на {next}", { current: current.label, next: next.label })} side="bottom-end">
      <button
        type="button"
        onClick={() => setLang(next.code)}
        aria-label={t("Язык интерфейса: {current}. Переключить на {next}", { current: current.label, next: next.label })}
        className="flex h-9 w-9 items-center justify-center rounded-full bg-surface text-[13px] font-semibold tracking-wide text-ink-2 ring-1 ring-line transition-colors hover:bg-panel-2 hover:text-ink"
      >
        <span lang={current.code}>{SHORT[current.code]}</span>
      </button>
    </RailTooltip>
  );
}
