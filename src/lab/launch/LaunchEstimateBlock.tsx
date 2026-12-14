import { Link } from "react-router-dom";
import { Clock, Coins, Gauge, Lock } from "lucide-react";
import { t } from "../../i18n/i18n";
import type { LaunchEstimateState } from "./useLaunchEstimate";
import { durationText, formatCredits, formatSeconds, queueText, quotaBlockedText, quotaText } from "./launchUi";

/** C4: оценка перед «Подтвердить и запустить» — что израсходует запуск, срок и (по флагу) кредиты.
 *  ready = false — оценка серая: запуск сейчас не пойдёт, но порядок величин виден заранее. */
export default function LaunchEstimateBlock({ state, compact }: { state: LaunchEstimateState; compact?: boolean }) {
  const { estimate, showCredits } = state;
  if (!estimate) return null;
  const { credits, quota, duration } = estimate;
  const quotaLine = quota ? quotaText(quota) : null;
  const level2 = duration.level2?.enabled ? duration.level2 : null;
  const ahead = duration.queue?.ahead ?? 0;
  return (
    <div data-launch-estimate data-ready={String(estimate.ready)} data-revision={estimate.draft_revision}
      className={`space-y-1 text-xs leading-snug ${compact ? "" : "rounded-xl bg-panel px-3 py-2.5"} ${estimate.ready ? "text-ink-2" : "text-muted opacity-70"}`}>
      {showCredits && credits.min != null && credits.max != null && (
        <p data-launch-credits className="flex items-start gap-1.5">
          <Coins aria-hidden className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
          <span>
            {t("Оценка: {min}–{max} кредитов (будет зарезервировано до {reserve})", { min: formatCredits(credits.min), max: formatCredits(credits.max), reserve: formatCredits(credits.reserve ?? credits.max) })}
            {!credits.charged && <> · <span data-launch-credits-note className="font-medium text-ink">{t("Пока не списываются")}</span></>}
            {credits.price_list?.status === "draft" && <span className="block text-muted">{t("Цены предварительные (ориентир ТЗ 9.2.2)")}</span>}
          </span>
        </p>
      )}
      {quota && quota.allowed === false && state.blocked ? (
        <p role="alert" data-launch-quota-blocked={quota.reason ?? ""} className="flex items-start gap-1.5 text-danger">
          <Lock aria-hidden className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
          <span>{quotaBlockedText(quota)} <Link to="/account/plan" className="font-medium underline underline-offset-2">{t("Тарифный план")}</Link></span>
        </p>
      ) : quotaLine && (
        <p data-launch-quota={quota?.source ?? ""} className="flex items-start gap-1.5">
          <Gauge aria-hidden className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
          <span>{quotaLine}</span>
        </p>
      )}
      <p data-launch-duration={duration.basis} className="flex items-start gap-1.5">
        <Clock aria-hidden className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
        <span>
          {durationText(duration)}
          {ahead > 0 && <>; <span data-launch-queue={ahead}>{queueText(ahead)}</span></>}
          {duration.basis === "default" && <span title={t("Замеров за 7 дней пока мало — показаны значения по умолчанию")} className="text-muted"> · {t("ориентир")}</span>}
          {level2 && <span data-launch-level2 className="block text-muted">{level2.p50_s != null && level2.p95_s != null
            ? t("Затем расчёт МКЭ уровня 2: ~{p50}, до {p95}", { p50: formatSeconds(level2.p50_s), p95: formatSeconds(level2.p95_s) })
            : t("Затем расчёт МКЭ уровня 2 — срок пока не известен")}</span>}
        </span>
      </p>
    </div>
  );
}
