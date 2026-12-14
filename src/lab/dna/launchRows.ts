import type { ReactNode } from "react";
import type { PassportLaunch } from "../../types/apiTypes/LaunchEstimateTypes";
import { getLocale, t } from "../../i18n/i18n";
import { formatCredits, formatSeconds } from "../launch/launchUi";

/** Паспорт C2 + C4: строки «оценка → факт» запуска в разделе «Запрос». Кредиты сервер отдаёт только при флаге. */
export function launchRows(launch: PassportLaunch | null | undefined): [string, ReactNode][] {
  if (!launch) return [];
  const rows: [string, ReactNode][] = [];
  const duration = launch.estimate?.duration;
  if (duration?.p50_s != null && duration.p95_s != null) {
    const basis = duration.basis === "default" ? ` · ${t("ориентир")}` : "";
    rows.push([t("Оценка срока"), `~${formatSeconds(duration.p50_s)}, ${t("до {p95}", { p95: formatSeconds(duration.p95_s) })}${basis}`]);
  }
  const credits = launch.estimate?.credits;
  if (credits?.min != null && credits.max != null) {
    rows.push([t("Оценка кредитов"), t("{min}–{max} кредитов", { min: formatCredits(credits.min), max: formatCredits(credits.max) })]);
  }
  const actual = launch.actual;
  if (actual?.duration_s != null) rows.push([t("Фактическое время"), formatSeconds(actual.duration_s)]);
  if (actual && (actual.llm_tokens_in || actual.llm_tokens_out)) {
    const n = (v: number | null | undefined) => (v ?? 0).toLocaleString(getLocale());
    rows.push([t("Токены модели (вход / выход)"), `${n(actual.llm_tokens_in)} / ${n(actual.llm_tokens_out)}`]);
  }
  return rows;
}
