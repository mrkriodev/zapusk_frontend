import { useEffect, useMemo, useRef, useState } from 'react';
import { getLang, getLocale, t } from '../../../i18n/i18n';
import { TYPE_COLOR, nodeAltName, nodeName, shortName, type GraphData, type GraphEdge, type GraphNode } from './graphModel';

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

type P = { x: number; y: number; r: number };

/** Ширина подписи тем же шрифтом, что у страницы (canvas measureText); без canvas — оценка. */
let measureCtx: CanvasRenderingContext2D | null | undefined;
function textWidth(text: string, size: number, weight: number): number {
  if (measureCtx === undefined) {
    try {
      measureCtx = document.createElement('canvas').getContext('2d');
    } catch {
      measureCtx = null;
    }
  }
  if (measureCtx) {
    const family = getComputedStyle(document.body).fontFamily || 'sans-serif';
    measureCtx.font = `${weight} ${size}px ${family}`;
    return measureCtx.measureText(text).width;
  }
  return [...text].reduce((s, ch) => s + (/[\u2e80-\u9fff\uff00-\uffef]/.test(ch) ? 1 : 0.6), 0) * size;
}
type Box = { x: number; y: number; w: number; h: number };

/** Силовая раскладка Фрюхтермана–Рейнгольда без зависимостей: отталкивание, пружины по рёбрам, притяжение к центру, без наложений. Детерминированная. */
function layout(nodes: GraphNode[], edges: GraphEdge[], w: number, h: number, radius: (n: GraphNode) => number): P[] {
  const n = nodes.length;
  const idx = new Map(nodes.map((d, i) => [d.id, i]));
  const bottom = w < 560 ? 52 : 44; // место под легенду
  const cx = w / 2;
  const cy = (h - bottom) / 2;
  const sx = w / Math.max(w, h);
  const sy = h / Math.max(w, h);
  const R = Math.min(w, h) * 0.42;
  const ps: P[] = nodes.map((d, i) => {
    const a = i * 2.399963;
    const rr = R * Math.sqrt((i + 0.5) / n);
    return { x: cx + Math.cos(a) * rr * (w / Math.min(w, h)) * 0.8, y: cy + Math.sin(a) * rr, r: radius(d) };
  });
  const links = edges
    .map((e) => ({ a: idx.get(e.source), b: idx.get(e.target), s: e.npmi }))
    .filter((l): l is { a: number; b: number; s: number } => l.a != null && l.b != null);
  const k = Math.sqrt((w * (h - bottom)) / n) * 0.68;
  const iters = 500;
  let temp = Math.min(w, h) / 6;
  for (let it = 0; it < iters; it++) {
    const fx = new Float64Array(n);
    const fy = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = ps[i].x - ps[j].x;
        let dy = ps[i].y - ps[j].y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 0.01) { dx = 0.1 * (i - j); dy = 0.1; d2 = dx * dx + dy * dy; }
        const d = Math.sqrt(d2);
        const f = (k * k) / d;
        fx[i] += (dx / d) * f; fy[i] += (dy / d) * f;
        fx[j] -= (dx / d) * f; fy[j] -= (dy / d) * f;
      }
    }
    for (const l of links) {
      const dx = ps[l.b].x - ps[l.a].x;
      const dy = ps[l.b].y - ps[l.a].y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = ((d * d) / k) * (0.6 + 0.8 * Math.max(0, l.s));
      fx[l.a] += (dx / d) * f; fy[l.a] += (dy / d) * f;
      fx[l.b] -= (dx / d) * f; fy[l.b] -= (dy / d) * f;
    }
    for (let i = 0; i < n; i++) {
      fx[i] += ((cx - ps[i].x) / sx) * 0.9;
      fy[i] += ((cy - ps[i].y) / sy) * 0.9;
      const m = Math.sqrt(fx[i] * fx[i] + fy[i] * fy[i]) || 1;
      ps[i].x += (fx[i] / m) * Math.min(temp, m);
      ps[i].y += (fy[i] / m) * Math.min(temp, m);
    }
    temp = Math.max(0.5, temp * 0.985);
    // без наложения кругов + рамка
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = ps[j].x - ps[i].x;
        const dy = ps[j].y - ps[i].y;
        const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
        const min = ps[i].r + ps[j].r + 6;
        if (d < min) {
          const s = (min - d) / 2;
          ps[i].x -= (dx / d) * s; ps[i].y -= (dy / d) * s;
          ps[j].x += (dx / d) * s; ps[j].y += (dy / d) * s;
        }
      }
      const pad = ps[i].r + 10;
      ps[i].x = Math.min(w - pad, Math.max(pad, ps[i].x));
      ps[i].y = Math.min(h - pad - bottom, Math.max(pad, ps[i].y));
    }
  }
  return ps;
}

export default function KnowledgeGraph({
  data,
  selected,
  onSelect,
}: {
  data: GraphData;
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const lang = getLang();
  const [hover, setHover] = useState<string | null>(null);
  const compact = w > 0 && w < 560;
  const maxFrag = useMemo(() => Math.max(1, ...data.nodes.map((n) => n.fragments)), [data]);
  const radius = useMemo(() => (n: GraphNode) => (compact ? 3 : 4) + (compact ? 9 : 14) * Math.sqrt(n.fragments / maxFrag), [compact, maxFrag]);
  const pos = useMemo(() => (w > 0 && h > 0 ? layout(data.nodes, data.edges, w, h, radius) : []), [data, w, h, radius]);
  const byId = useMemo(() => new Map(data.nodes.map((n, i) => [n.id, i])), [data]);
  const neighbors = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const e of data.edges) {
      if (!m.has(e.source)) m.set(e.source, new Set());
      if (!m.has(e.target)) m.set(e.target, new Set());
      m.get(e.source)!.add(e.target);
      m.get(e.target)!.add(e.source);
    }
    return m;
  }, [data]);
  const focus = hover ?? selected;
  const near = focus ? neighbors.get(focus) ?? new Set<string>() : null;
  const topLabels = useMemo(
    () => new Set([...data.nodes].sort((a, b) => b.fragments - a.fragments).slice(0, compact ? 8 : 22).map((n) => n.id)),
    [data, compact],
  );
  const maxEdge = useMemo(() => Math.max(1, ...data.edges.map((e) => e.fragments)), [data]);
  const hoverNode = hover ? data.nodes[byId.get(hover)!] : null;
  const hoverPos = hover && pos.length ? pos[byId.get(hover)!] : null;
  const hoverEdge = hover && selected && hover !== selected
    ? data.edges.find((e) => (e.source === hover && e.target === selected) || (e.target === hover && e.source === selected))
    : undefined;

  // Подписи без наложений. Порядок: выделенный узел, его соседи, затем крупные узлы.
  // Подпись не ставится, если пересекает уже поставленную подпись или любой чужой узел
  // (в том числе приглушённый); пробуем справа, слева, сверху, снизу. Выделенному узлу
  // подпись нужна всегда — если места нет, ставим справа/слева, остальные его обходят.
  const fs = compact ? 10.5 : 12;
  const legendH = compact ? 50 : 42;
  const labels: { id: string; lines: string[]; x: number; y: number; anchor: 'start' | 'end' | 'middle'; tone: 'focus' | 'near' | 'dim' | 'base' }[] = [];
  if (pos.length) {
    const placed: Box[] = [];
    const want = data.nodes
      .map((n, i) => ({ n, i, pri: n.id === focus ? 3 : near?.has(n.id) ? 2 : topLabels.has(n.id) && (!focus || !compact) ? 1 : 0 }))
      .filter((d) => d.pri > 0)
      .sort((a, b) => b.pri - a.pri || b.n.fragments - a.n.fragments);
    const PAD = 2;
    // Число помех для рамки подписи: выход за поле/легенду, чужие подписи, чужие узлы.
    const cost = (b: Box, own: number) =>
      (b.x < 2 || b.x + b.w > w - 2 || b.y < 2 || b.y + b.h > h - legendH ? 100 : 0) +
      placed.filter((o) => b.x < o.x + o.w + PAD && b.x + b.w + PAD > o.x && b.y < o.y + o.h + PAD && b.y + b.h + PAD > o.y).length * 10 +
      pos.filter((q, j) => {
        if (j === own) return false;
        const nx = Math.max(b.x, Math.min(q.x, b.x + b.w));
        const ny = Math.max(b.y, Math.min(q.y, b.y + b.h));
        return (q.x - nx) ** 2 + (q.y - ny) ** 2 < (q.r + 3) ** 2; // +3: кольцо выделения и «редкого»
      }).length;
    for (const d of want) {
      const p = pos[d.i];
      const text = shortName(d.n, lang);
      const weight = d.pri >= 3 ? 600 : 450;
      const lh = fs * 1.15;
      const variant = (lines: string[]) => {
        const tw = Math.max(...lines.map((t) => textWidth(t, fs, weight))) + 4;
        const th = lh * (lines.length - 1) + fs * 1.25 + 4;
        const k = (lines.length - 1) * lh; // высота между первой и последней строкой
        const opts: [number, number, 'start' | 'end' | 'middle', Box][] = [];
        // рамка по фактическим границам текста: от верха прописных до низа выносных элементов
        const add = (dx: number, base: number, anchor: 'start' | 'end' | 'middle') => {
          const x0 = anchor === 'start' ? dx - 2 : anchor === 'end' ? dx - tw + 2 : dx - tw / 2;
          opts.push([dx, base, anchor, { x: p.x + x0, y: p.y + base - fs * 0.95 - 2, w: tw, h: th }]);
        };
        // справа и слева — по центру и со сдвигом вверх/вниз
        for (const dy of [0, -th * 0.8, th * 0.8]) {
          add(p.r + 5, dy - k / 2 + fs * 0.36, 'start');
          add(-(p.r + 5), dy - k / 2 + fs * 0.36, 'end');
        }
        // сверху и снизу — по центру, со сдвигом вбок и (запасной ряд) чуть дальше от узла
        for (const lift of [0, th * 0.9]) {
          for (const sx of [0, -tw / 3, tw / 3]) {
            add(sx, -(p.r + 4) - fs * 0.3 - k - lift, 'middle');
            add(sx, p.r + 4 + fs * 0.95 + lift, 'middle');
          }
        }
        return opts.map((o) => ({ o, c: cost(o[3], d.i), lines })).reduce((m, x) => (x.c < m.c ? x : m));
      };
      let best = variant([text]);
      // выделенному узлу подпись нужна всегда: если в одну строку не помещается — пробуем две
      if (best.c > 0 && d.pri >= 3) {
        const words = text.split(' ');
        for (let cut = 1; cut < words.length; cut++) {
          const v = variant([words.slice(0, cut).join(' '), words.slice(cut).join(' ')]);
          if (v.c < best.c) best = v;
        }
      }
      const ok = best.c === 0 || d.pri >= 3 ? best.o : undefined;
      if (!ok) continue;
      placed.push(ok[3]);
      const tone = d.pri >= 3 ? 'focus' : d.pri === 2 ? 'near' : focus ? 'dim' : 'base';
      labels.push({ id: d.n.id, lines: best.lines, x: p.x + ok[0], y: p.y + ok[1], anchor: ok[2], tone });
    }
  }

  return (
    <div ref={ref} className="absolute inset-0" onClick={() => onSelect(null)}>
      {pos.length > 0 && (
        <svg width={w} height={h} className="block select-none" role="img" aria-label={t('Граф кластеров ядра знаний')}>
          <g>
            {data.edges.map((e) => {
              const a = pos[byId.get(e.source)!];
              const b = pos[byId.get(e.target)!];
              if (!a || !b) return null;
              const on = focus && (e.source === focus || e.target === focus);
              const dim = focus && !on;
              return (
                <line
                  key={`${e.source}-${e.target}`}
                  x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                  stroke={on ? 'var(--color-accent)' : 'var(--color-line-strong)'}
                  strokeWidth={(on ? 1.2 : 0.7) + 2.2 * Math.sqrt(e.fragments / maxEdge)}
                  strokeOpacity={dim ? 0.18 : on ? 0.95 : 0.75}
                />
              );
            })}
          </g>
          <g>
            {data.nodes.map((n, i) => {
              const p = pos[i];
              const isF = n.id === focus;
              const dim = focus && !isF && !near?.has(n.id);
              return (
                <g
                  key={n.id}
                  data-id={n.id}
                  transform={`translate(${p.x},${p.y})`}
                  className="cursor-pointer"
                  opacity={dim ? 0.28 : 1}
                  onMouseEnter={() => setHover(n.id)}
                  onMouseLeave={() => setHover(null)}
                  onClick={(ev) => { ev.stopPropagation(); onSelect(n.id === selected ? null : n.id); }}
                >
                  <circle r={p.r + 3} fill="transparent" />
                  {n.id === selected && <circle r={p.r + 4} fill="none" stroke="var(--color-accent)" strokeWidth={2} />}
                  <circle r={p.r} fill={TYPE_COLOR[n.type]} stroke="var(--color-panel)" strokeWidth={1.5} />
                  {n.rare && <circle r={p.r + 2.5} fill="none" stroke={TYPE_COLOR[n.type]} strokeWidth={1.2} strokeDasharray="2 2" />}
                </g>
              );
            })}
          </g>
          {/* Подписи — отдельным слоем поверх узлов и линий, без прозрачности группы: обводка цветом
              фона отделяет текст от линий; приглушённые — цвет muted (контраст ≥ 4,5:1 в обеих темах) */}
          <g pointerEvents="none">
            {labels.map((l) => (
              <text
                key={l.id}
                data-label={l.id}
                x={l.x}
                y={l.y}
                textAnchor={l.anchor}
                fontSize={fs}
                fontWeight={l.tone === 'focus' ? 600 : 450}
                fill={l.tone === 'focus' ? 'var(--color-ink)' : l.tone === 'dim' ? 'var(--color-muted)' : 'var(--color-ink-2)'}
                paintOrder="stroke"
                stroke="var(--color-panel)"
                strokeWidth={4}
                strokeLinejoin="round"
              >
                {l.lines.length === 1
                  ? l.lines[0]
                  : l.lines.map((t, k) => (
                      <tspan key={k} x={l.x} dy={k ? fs * 1.15 : 0}>
                        {t}
                      </tspan>
                    ))}
              </text>
            ))}
          </g>
        </svg>
      )}
      {hoverNode && hoverPos && (
        <div
          className="pointer-events-none absolute z-10 max-w-[240px] rounded-xl bg-card px-3 py-2 text-xs shadow-md ring-1 ring-line"
          style={{
            left: Math.min(Math.max(8, hoverPos.x + 14), w - 248),
            top: hoverPos.y > h - 120 ? hoverPos.y - 86 : hoverPos.y + 14,
          }}
        >
          <p className="font-medium text-ink">{nodeName(hoverNode, lang)}</p>
          <p className="text-muted">{nodeAltName(hoverNode, lang)}</p>
          {hoverNode.rare && <p className="mt-1 text-[11px] font-medium text-accent-text">{t('редкое · ядро ZAPUSK')}</p>}
          <p className="mt-1 tabular-nums text-ink-2">
            {t('{n} фрагментов · {s} источников · {k} связей', {
              n: hoverNode.fragments.toLocaleString(getLocale()),
              s: hoverNode.sources,
              k: neighbors.get(hoverNode.id)?.size ?? 0,
            })}
          </p>
          {hoverEdge && (
            <p className="mt-1 tabular-nums text-accent-text">{t('вместе с выбранным: {n} фрагментов', { n: hoverEdge.fragments.toLocaleString(getLocale()) })}</p>
          )}
        </div>
      )}
    </div>
  );
}
