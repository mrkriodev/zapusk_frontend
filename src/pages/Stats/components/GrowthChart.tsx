import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getLocale, t } from '../../../i18n/i18n';

/** group — серия значений (например, версия контрольного набора): на смене группы линия рвётся */
export type GrowthPoint = { day: string; value: number | null; group?: string | null };
/** Высота ряда подписей меток над графиком, px */
const LANE = 20;

/** Вертикальная метка на дне: подпись над графиком и пояснение при наведении/фокусе */
export type GrowthMarker = { day: string; label: string; hint: string };

const DAY_MS = 86_400_000;

/** Широкие знаки (китайские, японские, корейские, полноширинные скобки и знаки препинания) — примерно в кегль */
const WIDE = /[\u1100-\u115f\u2e80-\u303f\u3040-\u30ff\u3130-\u318f\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60\uffe0-\uffe6]/u;
/** Оценка ширины подписи метки до отрисовки: 11 px на широкий знак, ≈6,2 px на прочий (кегль 11 px) + поля и рамка */
function estimateMarkWidth(label: string) {
  let px = 0;
  for (const ch of label) px += WIDE.test(ch) ? 11 : 6.2;
  return Math.ceil(px) + 14;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const shortDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString(getLocale(), { day: '2-digit', month: '2-digit', timeZone: 'UTC' });

/**
 * Линия по дням. Ось X — календарные даты, а не порядковые номера точек: день, которого
 * нет в данных или со значением null, остаётся пустым местом, линия через него не идёт.
 */
export default function GrowthChart({
  data,
  label,
  format,
  color = 'var(--color-accent)',
  height = 180,
  markers = [],
}: {
  data: GrowthPoint[];
  label: string;
  format: (v: number) => string;
  color?: string;
  height?: number;
  markers?: GrowthMarker[];
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [markHover, setMarkHover] = useState<string | null>(null);
  // Фактическая ширина подписей меток после отрисовки (ревью #314): оценка — только для первого прохода.
  // ResizeObserver ловит и смену ширины после загрузки шрифта; ключ — номер метки, от ряда ширина не зависит
  const markEls = useRef(new Map<number, HTMLSpanElement>());
  const [markW, setMarkW] = useState<Record<number, number>>({});

  // Календарь от первого до последнего дня: пропущенные даты — null
  const byDay = new Map(data.map((d) => [d.day, d]));
  const first = data.length ? Math.min(...data.map((d) => dayMs(d.day))) : 0;
  const last = data.length ? Math.max(...data.map((d) => dayMs(d.day))) : 0;
  const days: GrowthPoint[] = [];
  for (let ms = first; data.length && ms <= last; ms += DAY_MS) {
    const day = isoDay(ms);
    const p = byDay.get(day);
    days.push({ day, value: p?.value ?? null, group: p?.group ?? null });
  }

  const vals = days.map((d) => d.value).filter((v): v is number => v != null);
  const padR = 12;
  const marks = markers.filter((m) => data.length && dayMs(m.day) >= first && dayMs(m.day) <= last);
  // Ключ замера — по тем меткам, что реально на графике (номер = mi в markEls), и по тому, отрисованы ли подписи вообще
  // (width > 0). Раньше ключ собирался из всех markers: метка уходила за край ряда — ключ тот же, ширины со сдвигом номеров
  const markKey = `${width > 0}\u0001${marks.map((m, mi) => `${mi}:${m.day}:${m.label}`).join('\u0000')}`;
  useLayoutEffect(() => {
    const els = markEls.current;
    if (!els.size || typeof ResizeObserver === 'undefined') return;
    const read = () =>
      setMarkW((prev) => {
        const next: Record<number, number> = {};
        let changed = false;
        for (const [i, el] of els) {
          const v = Math.ceil(el.getBoundingClientRect().width) + 2; // + рамка ring-1 с двух сторон
          next[i] = v;
          if (prev[i] !== v) changed = true;
        }
        return changed || Object.keys(prev).length !== Object.keys(next).length ? next : prev;
      });
    read();
    const ro = new ResizeObserver(read);
    for (const el of els.values()) ro.observe(el);
    return () => ro.disconnect();
  }, [markKey]);
  const padB = 26;
  const w = Math.max(width, 200);
  let min = vals.length ? Math.min(...vals) : 0;
  let max = vals.length ? Math.max(...vals) : 1;
  if (min === max) {
    const d = Math.abs(min) * 0.05 || 1;
    min -= d;
    max += d;
  } else {
    const d = (max - min) * 0.08;
    min -= d;
    max += d;
  }
  let ticks = [0, 0.5, 1].map((k) => min + (max - min) * k);
  // Почти ровный ряд: подписи совпадают после округления — оставляем одну, по центру
  if (new Set(ticks.map((v) => format(v))).size < ticks.length) ticks = [(min + max) / 2];
  // Ширина левой оси — по самой длинной подписи (≈6,5 px на символ при 11 px)
  const padL = Math.max(36, Math.ceil(Math.max(...ticks.map((v) => format(v).length)) * 6.5) + 12);
  const n = days.length;
  const innerW = w - padL - padR;
  const x = (i: number) => padL + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const dayIndex = (day: string) => Math.round((dayMs(day) - first) / DAY_MS);
  // Подписи меток не накладываются (замечание дизайнера 22.12, «новый контрольный набор» ×2): ширина — фактическая после
  // отрисовки, до неё — оценка с учётом широких знаков; метка, которой нет места в ряду, уходит рядом ниже; полоса над
  // графиком растёт на ряд
  const lanes: number[] = [];
  const laneEnds: number[] = [];
  // Подпись шире места от метки до края — прижата к краю графика, как и в расчёте рядов ниже (иначе выходила за карточку)
  const pin: ('l' | 'r' | null)[] = [];
  for (const [mi, m] of marks.entries()) {
    const mx = x(dayIndex(m.day));
    const lw = Math.min(w, markW[mi] ?? estimateMarkWidth(m.label));
    const left = mx > w / 2 ? Math.max(0, mx - lw) : Math.min(mx, w - lw);
    let lane = laneEnds.findIndex((end) => end + 6 <= left);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = left + lw;
    lanes.push(lane);
    pin.push(mx > w / 2 ? (mx - lw < 0 ? 'l' : null) : mx + lw > w ? 'r' : null);
  }
  const laneCount = laneEnds.length;
  const H = height + Math.max(0, laneCount - 1) * LANE;
  // Над метками — полоса для подписей, чтобы они не ложились на линию
  const padT = marks.length ? 30 + Math.max(0, laneCount - 1) * LANE : 10;
  const innerH = H - padT - padB;
  const y = (v: number) => padT + innerH - ((v - min) / (max - min)) * innerH;

  // Отрезки без пропусков; одиночная точка между пропусками рисуется кружком
  const segs: string[] = [];
  const dots: number[] = [];
  let cur = '';
  let len = 0;
  let group: string | null | undefined;
  const close = (i: number) => {
    if (len === 1) dots.push(i - 1);
    if (cur) segs.push(cur);
    cur = '';
    len = 0;
  };
  days.forEach((d, i) => {
    if (d.value == null) {
      close(i);
      return;
    }
    // Смена группы (набора) — значения несопоставимы, линию не соединяем
    if (len && d.group != null && group != null && d.group !== group) close(i);
    if (d.group != null) group = d.group;
    cur += `${cur ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`;
    len += 1;
  });
  if (len === 1) dots.push(n - 1);
  if (cur) segs.push(cur);
  const showAll = vals.length <= 3;

  const labelEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(innerW / 64))));
  const h = hover != null ? days[hover] : null;

  return (
    <div ref={ref} className="relative w-full">
      {width > 0 && (
        <svg
          role="img"
          aria-label={label}
          width={w}
          height={H}
          className="block"
          onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const i = n <= 1 ? 0 : Math.round(((e.clientX - r.left - padL) / Math.max(1, innerW)) * (n - 1));
            setHover(i >= 0 && i < n ? i : null);
          }}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line x1={padL} x2={w - padR} y1={y(v)} y2={y(v)} stroke="var(--color-line)" />
              <text x={padL - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--color-muted)">
                {format(v)}
              </text>
            </g>
          ))}
          {days.map((d, i) =>
            i % labelEvery === 0 || i === n - 1 ? (
              i === n - 1 || n - 1 - i >= labelEvery * 0.6 ? (
                <text key={d.day} x={x(i)} y={H - 8} textAnchor={n > 1 && i === n - 1 ? 'end' : n > 1 && i === 0 ? 'start' : 'middle'} fontSize="11" fill="var(--color-muted)">
                  {shortDay(d.day)}
                </text>
              ) : null
            ) : null,
          )}
          {marks.map((m) => (
            <line key={m.day} x1={x(dayIndex(m.day))} x2={x(dayIndex(m.day))} y1={padT - 6} y2={padT + innerH} stroke="var(--color-warning, #c77700)" strokeDasharray="2 3" />
          ))}
          {segs.map((p) => (
            <path key={p} d={p} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {days.map((d, i) =>
            d.value != null && (showAll || dots.includes(i)) ? <circle key={d.day} cx={x(i)} cy={y(d.value)} r="3.5" fill={color} /> : null,
          )}
          {h && hover != null && (
            <>
              <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + innerH} stroke="var(--color-line-strong)" strokeDasharray="3 3" />
              {h.value != null && <circle cx={x(hover)} cy={y(h.value)} r="4" fill={color} stroke="var(--color-card)" strokeWidth="2" />}
            </>
          )}
        </svg>
      )}
      {width > 0 &&
        marks.map((m, mi) => {
          const mx = x(dayIndex(m.day));
          const right = mx > w / 2;
          return (
            <span
              key={m.day}
              tabIndex={0}
              role="note"
              aria-label={`${m.label}. ${m.hint}`}
              title={m.hint}
              onMouseEnter={() => setMarkHover(m.day)}
              onMouseLeave={() => setMarkHover(null)}
              onFocus={() => setMarkHover(m.day)}
              onBlur={() => setMarkHover(null)}
              className="absolute cursor-help whitespace-nowrap rounded bg-card px-1.5 py-0.5 text-[11px] leading-4 text-ink ring-1 ring-line outline-none focus-visible:ring-accent"
              data-lane={lanes[mi]}
              ref={(el) => {
                if (el) markEls.current.set(mi, el);
                else markEls.current.delete(mi);
              }}
              style={{ top: lanes[mi] * LANE, ...(pin[mi] === 'l' ? { left: 0 } : pin[mi] === 'r' ? { right: 0 } : right ? { right: Math.max(0, w - mx - 1) } : { left: Math.max(0, mx - 1) }) }}
            >
              {m.label}
            </span>
          );
        })}
      {marks.map((m, mi) =>
        markHover === m.day ? (
          <div
            key={m.day}
            role="tooltip"
            className="pointer-events-none absolute z-10 w-60 rounded-lg bg-card px-2.5 py-1.5 text-xs leading-snug text-ink shadow-[0_6px_20px_rgb(0_0_0/0.12)] ring-1 ring-line"
            style={{ top: lanes[mi] * LANE + 24, left: Math.min(Math.max(0, x(dayIndex(m.day)) - 120), Math.max(0, w - 240)) }}
          >
            {m.hint}
          </div>
        ) : null,
      )}
      {h && hover != null && !markHover && (
        <div
          className="pointer-events-none absolute top-0 rounded-lg bg-card px-2.5 py-1.5 text-xs shadow-[0_6px_20px_rgb(0_0_0/0.12)] ring-1 ring-line"
          style={{ left: Math.min(Math.max(0, x(hover) - 60), w - 130) }}
        >
          <div className="text-muted">{shortDay(h.day)}</div>
          <div className="font-medium tabular-nums text-ink">{h.value != null ? format(h.value) : t('нет данных за день')}</div>
        </div>
      )}
    </div>
  );
}
