import { createPortal } from "react-dom";
import { t } from "../../../i18n/i18n";
import { cssGradient, NO_DATA_COLOR, type ColormapId } from "./colormaps";
import { fmtValue } from "./fmt";

type Props = {
  overlay: HTMLElement;
  name: string;
  unit: string;
  min: number;
  max: number;
  colormap: ColormapId;
  bands: number;
  limit?: number;
  /** Фактические мин/макс поля — если выходят за шкалу, показываем стрелки */
  dataMin: number;
  dataMax: number;
  missing: number;
  testData: boolean;
};

/** Легенда цветовой шкалы поверх 3D-вида (портал в viewer.overlay) */
export default function FieldLegend(p: Props) {
  const span = p.max - p.min || 1;
  const tickCount = p.bands > 0 && p.bands <= 12 ? p.bands : 6;
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) => p.min + (span * i) / tickCount);
  const pct = (v: number) => Math.min(100, Math.max(0, ((v - p.min) / span) * 100));
  const unit = p.unit === "1" ? "" : p.unit;
  const over = p.dataMax > p.max + span * 1e-6;
  const under = p.dataMin < p.min - span * 1e-6;

  return createPortal(
    <div
      data-testid="field-legend"
      data-studio-label-obstacle
      role="img"
      aria-label={t("Шкала «{name}»: от {min} до {max} {unit}", { name: p.name, min: fmtValue(p.min), max: fmtValue(p.max), unit })}
      className="pointer-events-auto absolute left-2 top-2 max-w-[46%] rounded-2xl bg-card/90 px-3 py-2.5 text-ink shadow-[0_4px_16px_rgb(0_0_0/0.12)] ring-1 ring-line backdrop-blur-sm sm:left-3 sm:top-3 sm:max-w-none"
    >
      <p className="truncate text-xs font-medium sm:text-[13px]" title={p.name}>{p.name}</p>
      <p className="mb-2 text-[11px] text-muted">{unit ? t("Единица: {unit}", { unit }) : t("Безразмерная величина")}</p>
      <div className="flex gap-2">
        <div className="relative h-28 w-3 shrink-0 rounded-sm ring-1 ring-line-strong sm:h-48" style={{ background: cssGradient(p.colormap, p.bands) }}>
          {p.limit !== undefined && p.limit >= p.min && p.limit <= p.max && (
            <span data-testid="legend-limit" className="absolute -left-1 -right-1 h-0.5 bg-ink" style={{ bottom: `${pct(p.limit)}%` }} />
          )}
        </div>
        <ol className="relative h-28 min-w-[3.5rem] text-[11px] tabular-nums text-ink-2 sm:h-48">
          {ticks.map((v, i) => (
            <li key={i} className={`absolute left-0 whitespace-nowrap leading-none ${tickCount > 6 && i % 2 && i !== tickCount ? "hidden sm:block" : ""}`} style={{ bottom: `calc(${pct(v)}% - 0.5em)` }}>
              {fmtValue(v)}
              {i === tickCount && over ? " ▲" : ""}
              {i === 0 && under ? " ▼" : ""}
            </li>
          ))}
        </ol>
      </div>
      {p.limit !== undefined && (
        <p className="mt-2 text-[11px] text-ink-2">
          <span className="mr-1 inline-block h-0.5 w-3 align-middle bg-ink" />
          {t("Допускаемое: {value} {unit}", { value: fmtValue(p.limit), unit })}
        </p>
      )}
      {p.missing > 0 && (
        <p className="mt-1 text-[11px] text-ink-2">
          <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: NO_DATA_COLOR }} />
          {t("Нет данных")}
        </p>
      )}
      {p.testData && <p className="mt-1.5 inline-block rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-ink">{t("Тестовые данные")}</p>}
    </div>,
    p.overlay,
  );
}
