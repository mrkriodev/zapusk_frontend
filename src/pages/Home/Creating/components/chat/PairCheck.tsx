import { AlertTriangle, CircleCheck, CircleHelp, Loader2, OctagonX } from "lucide-react";
import { t } from "../../../../../i18n/i18n";
import type { PairCheck as Check, PairCheckAlternative, PairCheckStatus } from "../../../../../types/apiTypes/DialogTypes";

type Props = {
  check: Check;
  busy: boolean;
  /** Альтернатива применяется обычной фразой в чат (отдельного эндпоинта нет) */
  onApply: (text: string) => void;
};

const FUEL: Record<string, string> = { Methane: "метан", LH2: "водород", Ethanol: "этанол", Kerosene: "керосин", MMH: "ММГ", UDMH: "НДМГ" };
const OXIDIZER: Record<string, string> = { LOX: "жидкий кислород", NTO: "АТ", N2O: "закись азота", H2O2: "перекись водорода" };

const tone: Record<PairCheckStatus, string> = {
  ok: "text-ink-2",
  warn: "bg-warning-soft text-warning ring-1 ring-warning/40",
  fail: "bg-danger-soft text-danger ring-1 ring-danger/40",
  unknown: "bg-panel-2 text-ink-2 ring-1 ring-line",
  pending: "text-muted",
};
const altTone: Record<PairCheckAlternative["status"], string> = { ok: "text-success", warn: "text-warning", fail: "text-danger", unknown: "text-muted" };
const altLabel: Record<PairCheckAlternative["status"], string> = { ok: "проходит", warn: "с оговорками", fail: "не проходит", unknown: "не проверено" };

/** Фраза для чата: диалог разбирает её как обычную правку черновика. */
function alternativePhrase(alt: PairCheckAlternative): string | null {
  const change = alt.change ?? {};
  if (alt.kind === "fuel" && typeof change.fuel === "string") {
    const fuel = t(FUEL[change.fuel] ?? change.fuel);
    const ox = typeof change.oxidizer === "string" ? t(OXIDIZER[change.oxidizer] ?? change.oxidizer) : null;
    return ox ? t("поменяй топливо на {fuel}, окислитель на {oxidizer}", { fuel, oxidizer: ox }) : t("поменяй топливо на {fuel}", { fuel });
  }
  if (alt.kind === "film" && typeof change.film_cooling_pct === "number") {
    return t("завеса {pct} % горючего", { pct: change.film_cooling_pct });
  }
  if (alt.kind === "material" && typeof change.material === "string") {
    const profile = typeof change.material_profile_id === "string" ? change.material_profile_id : null;
    return profile ? t("поменяй материал на {material} ({profile})", { material: change.material, profile })
      : t("поменяй материал на {material}", { material: change.material });
  }
  return null;
}

/** Ранняя проверка пары «топливо + материал + Pc» под карточкой «Как я понял» (T83). Запуск не блокирует. */
export default function PairCheck({ check, busy, onApply }: Props) {
  const { status } = check;
  if (status === "pending") {
    return (
      <p data-pair-check data-status={status} role="status" className="mt-3 flex items-center gap-2 px-1 text-[13px] text-muted">
        <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin" />
        {t("Проверяю пару топливо + материал…")}
      </p>
    );
  }
  if (status === "ok") {
    return (
      <p data-pair-check data-status={status} className="mt-3 flex items-start gap-2 px-1 text-[13px] text-ink-2">
        <CircleCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-success" />
        <span>{t("Пара проходит (оценка)")}<span className="text-muted"> · {check.reason}</span></span>
      </p>
    );
  }
  const Icon = status === "fail" ? OctagonX : status === "warn" ? AlertTriangle : CircleHelp;
  const title = status === "fail" ? t("Пара не проходит (оценка)") : status === "warn" ? t("Пара проходит с оговорками (оценка)") : t("Пару не удалось проверить");
  const alternatives = status === "fail" || status === "unknown" ? check.alternatives ?? [] : [];
  const note = check.reference?.CuCrZr_note;
  return (
    <section data-pair-check data-status={status} aria-label={title} className={`mt-3 rounded-xl px-3 py-2.5 ${tone[status]}`}>
      <p className="flex items-start gap-2 text-sm font-medium">
        <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{title}</span>
      </p>
      <p className="mt-1 pl-6 text-[13px] leading-snug text-ink-2">{check.reason}</p>
      {alternatives.length > 0 && (
        <>
          <p className="mt-2 pl-6 text-xs font-medium text-ink-2">{t("Что можно поменять")}</p>
          <ul className="mt-1 flex flex-col gap-1 pl-6">
            {alternatives.map((alt) => {
              const phrase = alternativePhrase(alt);
              return (
                <li key={alt.label} data-alt-kind={alt.kind} data-alt-status={alt.status}
                  className="flex flex-col gap-1 rounded-lg bg-card px-2.5 py-1.5 text-ink ring-1 ring-line sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium">
                      {alt.label} <span className={`whitespace-nowrap text-xs font-normal ${altTone[alt.status]}`}>· {t(altLabel[alt.status])}</span>
                    </p>
                    <p className="text-xs leading-snug text-muted">{alt.reason}</p>
                  </div>
                  {phrase && (
                    <button type="button" disabled={busy} onClick={() => onApply(phrase)}
                      className="shrink-0 self-start rounded-full bg-panel-2 px-3 py-1 text-xs font-medium text-ink transition-colors hover:bg-panel-3 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50 sm:self-center">
                      {t("Применить")}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {note && (
        <details className="mt-2 pl-6 text-xs text-muted">
          <summary className="cursor-pointer select-none">{t("Справка по паре")}</summary>
          <p className="mt-1 leading-snug">{note}</p>
          {check.reference?.alt_note && <p className="mt-1 leading-snug">{check.reference.alt_note}</p>}
        </details>
      )}
      <p className="mt-2 pl-6 text-xs text-muted">{t("Это быстрая оценка: окончательный вердикт даст полный расчёт. Запуск не заблокирован.")}</p>
    </section>
  );
}
