/**
 * Общее разнесение подписей поверх 3D-вида для всех инструментов Студии.
 * Подпись ставится над своей точкой; если место занято другой подписью или
 * элементом с data-studio-label-obstacle (например, легендой полей), она
 * сдвигается к ближайшему свободному месту, а к точке тянется выноска.
 */

export type LabelItem = {
  el: HTMLElement;
  /** Точка, к которой относится подпись, в пикселях слоя */
  x: number;
  y: number;
};

type Rect = { x: number; y: number; w: number; h: number };

const GAP = 4;
/** Насколько подпись поднята над точкой, в долях её высоты */
const LIFT = 1.3;
/** Сдвиг, начиная с которого рисуется выноска, px */
const LEADER_FROM = 3;
const SVG_NS = "http://www.w3.org/2000/svg";

/** Прямоугольники видимых препятствий в координатах слоя */
export function obstacles(overlay: HTMLElement, skip?: Set<Element>): Rect[] {
  const box = overlay.getBoundingClientRect();
  const out: Rect[] = [];
  overlay.querySelectorAll<HTMLElement>("[data-studio-label-obstacle]").forEach((o) => {
    if (skip?.has(o)) return;
    const r = o.getBoundingClientRect();
    if (r.width && r.height) out.push({ x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height });
  });
  return out;
}

const hits = (a: Rect, b: Rect) => a.x < b.x + b.w + GAP && a.x + a.w + GAP > b.x && a.y < b.y + b.h + GAP && a.y + a.h + GAP > b.y;

/** Расставить подписи без перекрытий; возвращает итоговые прямоугольники (null — подпись скрыта) */
export function layoutLabels(overlay: HTMLElement, items: LabelItem[], leaders?: SVGSVGElement | null): (Rect | null)[] {
  const w = overlay.clientWidth;
  const h = overlay.clientHeight;
  const own = new Set<Element>(items.map((i) => i.el));
  const placed: Rect[] = obstacles(overlay, own);
  const result: (Rect | null)[] = [];
  const lines: string[] = [];
  for (const { el, x: ax, y: ay } of items) {
    if (el.style.display === "none") { result.push(null); continue; }
    const bw = el.offsetWidth;
    const bh = el.offsetHeight;
    const clampX = (xx: number) => Math.min(Math.max(xx, 0), Math.max(w - bw, 0));
    const clampY = (yy: number) => Math.min(Math.max(yy, 0), Math.max(h - bh, 0));
    const x0 = ax - bw / 2;
    const y0 = ay - bh * LIFT;
    const free = (xx: number, yy: number) => yy >= 0 && yy + bh <= h && !placed.some((r) => hits({ x: xx, y: yy, w: bw, h: bh }, r));
    // Кандидаты по близости: над точкой, рядом справа и слева в том же ряду, затем ряды выше и ниже
    const step = bh + GAP;
    const xs = [x0, x0 + bw + GAP * 2, x0 - bw - GAP * 2];
    let x = clampX(x0);
    let y = clampY(y0);
    let found = free(x, y);
    for (let k = 0; !found && k <= 2 * placed.length + 2; k++) {
      const row = y0 + (k === 0 ? 0 : (k % 2 ? -1 : 1) * Math.ceil(k / 2) * step);
      for (const xx of xs) {
        const cx = clampX(xx);
        if (free(cx, row)) { x = cx; y = row; found = true; break; }
      }
    }
    if (!found) { x = clampX(x0); y = Math.max(...placed.map((r) => r.y + r.h), y0) + GAP; }
    const rect = { x, y, w: bw, h: bh };
    placed.push(rect);
    result.push(rect);
    el.style.transform = `translate(${x}px, ${y}px)`;
    const moved = Math.abs(y - clampY(y0)) > LEADER_FROM || Math.abs(x - clampX(x0)) > LEADER_FROM;
    el.toggleAttribute("data-label-moved", moved);
    if (moved) {
      // Выноска от точки к ближайшей точке рамки подписи
      const ex = Math.min(Math.max(ax, x), x + bw);
      const ey = Math.min(Math.max(ay, y), y + bh);
      if (Math.hypot(ex - ax, ey - ay) > LEADER_FROM) lines.push(`M${ax.toFixed(1)} ${ay.toFixed(1)}L${ex.toFixed(1)} ${ey.toFixed(1)}`);
    }
  }
  if (leaders) {
    const path = leaders.firstElementChild as SVGPathElement | null;
    path?.setAttribute("d", lines.join(""));
    leaders.dataset.leaders = String(lines.length);
  }
  return result;
}

/** Слой для выносок (SVG во весь слой, не ловит мышь); убирается вызовом remove() */
export function createLeaders(overlay: HTMLElement): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("data-studio-leaders", "");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "pointer-events-none absolute inset-0 h-full w-full overflow-visible text-ink");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.25");
  path.setAttribute("stroke-linecap", "round");
  svg.appendChild(path);
  overlay.prepend(svg);
  return svg;
}
