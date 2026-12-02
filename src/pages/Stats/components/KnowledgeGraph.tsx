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

  // Подписи: фокус — всегда; соседи и крупные узлы — если не накладываются. Пробуем справа, слева, сверху, снизу.
  const fs = compact ? 10.5 : 12;
  const legendH = compact ? 50 : 42;
  const placed: Box[] = [];
  const labelAt = new Map<string, { x: number; y: number; anchor: 'start' | 'end' | 'middle' }>();
  if (pos.length) {
    const want = data.nodes
      .map((n, i) => ({ n, i, pri: n.id === focus ? 3 : near?.has(n.id) ? 2 : topLabels.has(n.id) && (!focus || !compact) ? 1 : 0 }))
      .filter((d) => d.pri > 0)
      .sort((a, b) => b.pri - a.pri || b.n.fragments - a.n.fragments);
    const hit = (b: Box) =>
      b.x < 2 || b.x + b.w > w - 2 || b.y < 2 || b.y + b.h > h - legendH ||
      placed.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y) ||
      pos.some((q, j) => {
        if (focus && data.nodes[j].id !== focus && !near?.has(data.nodes[j].id)) return false; // приглушённые узлы не мешают подписям
        const nx = Math.max(b.x, Math.min(q.x, b.x + b.w));
        const ny = Math.max(b.y, Math.min(q.y, b.y + b.h));
        return (q.x - nx) ** 2 + (q.y - ny) ** 2 < (q.r + 1) ** 2;
      });
    for (const d of want) {
      const p = pos[d.i];
      const label = shortName(d.n, lang);
      // CJK-иероглиф примерно вдвое шире латинской буквы
      const tw = [...label].reduce((s, ch) => s + (/[\u2e80-\u9fff\uff00-\uffef]/.test(ch) ? 1 : 0.6), 0) * fs + 6;
      const th = fs + 3;
      const opts: [number, number, 'start' | 'end' | 'middle', Box][] = [
        [p.r + 4, 4, 'start', { x: p.x + p.r + 3, y: p.y - th / 2, w: tw, h: th }],
        [-(p.r + 4), 4, 'end', { x: p.x - p.r - 3 - tw, y: p.y - th / 2, w: tw, h: th }],
        [0, -(p.r + 5), 'middle', { x: p.x - tw / 2, y: p.y - p.r - 4 - th, w: tw, h: th }],
        [0, p.r + fs + 3, 'middle', { x: p.x - tw / 2, y: p.y + p.r + 3, w: tw, h: th }],
      ];
      const ok = opts.find((o) => !hit(o[3])) ?? (d.pri >= 3 ? opts[p.x > w * 0.7 ? 1 : 0] : undefined);
      if (ok) {
        placed.push(ok[3]);
        labelAt.set(d.n.id, { x: ok[0], y: ok[1], anchor: ok[2] });
      }
    }
  }

  return (
    <div ref={ref} className="absolute inset-0" onClick={() => onSelect(null)}>
      {pos.length > 0 && (
        <svg width={w} height={h} className="block select-none" role="img" aria-label={t('Граф понятий ядра знаний')}>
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
              const lab = labelAt.get(n.id);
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
                  {lab && (
                    <text
                      x={lab.x}
                      y={lab.y}
                      textAnchor={lab.anchor}
                      fontSize={fs}
                      fontWeight={isF ? 600 : 450}
                      fill={isF ? 'var(--color-ink)' : 'var(--color-ink-2)'}
                      paintOrder="stroke"
                      stroke="var(--color-panel)"
                      strokeWidth={3.5}
                      strokeLinejoin="round"
                    >
                      {shortName(n, lang)}
                    </text>
                  )}
                </g>
              );
            })}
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
          {hoverNode.rare && <p className="mt-1 text-[11px] font-medium text-accent">{t('редкое · ядро ZAPUSK')}</p>}
          <p className="mt-1 tabular-nums text-ink-2">
            {t('{n} фрагментов · {s} источников · {k} связей', {
              n: hoverNode.fragments.toLocaleString(getLocale()),
              s: hoverNode.sources,
              k: neighbors.get(hoverNode.id)?.size ?? 0,
            })}
          </p>
          {hoverEdge && (
            <p className="mt-1 tabular-nums text-accent">{t('вместе с выбранным: {n} фрагментов', { n: hoverEdge.fragments.toLocaleString(getLocale()) })}</p>
          )}
        </div>
      )}
    </div>
  );
}
