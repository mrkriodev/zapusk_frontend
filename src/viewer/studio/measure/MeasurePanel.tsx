import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Trash2 } from "lucide-react";
import { getLocale, t } from "../../../i18n/i18n";
import type { StudioToolProps, ViewerContext } from "../types";
import { useToolState } from "../toolState";
import { angleDeg, circlePoints, circleThrough, closestOnSegment, POINTS_NEEDED, type MeasureMode, type MeasurePoint, type SnapKind } from "./measureMath";

type Measurement = { id: number; mode: MeasureMode; points: MeasurePoint[] };

const MODES: { id: MeasureMode; label: string; hint: string }[] = [
  { id: "distance", label: "Расстояние", hint: "Щёлкните по двум точкам модели" },
  { id: "angle", label: "Угол", hint: "Щёлкните по трём точкам: вторая — вершина угла" },
  { id: "radius", label: "Радиус", hint: "Щёлкните по трём точкам на дуге или окружности" },
];
const MODE_TITLE: Record<MeasureMode, string> = { distance: "Расстояние", angle: "Угол", radius: "Радиус" };
const SNAP_LABEL: Record<SnapKind, string> = { vertex: "вершина", edge: "ребро", surface: "поверхность" };
const COLOR = 0x1a73e8;
const PENDING_COLOR = 0xf59e0b;
const SNAP_PX = { vertex: 12, edge: 8 };
const CLICK_PX = 5;

const fmt = (value: number, digits: number) =>
  value.toLocaleString(getLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
const mm = (value: number) => t("{value} мм", { value: fmt(value, 2) });
const deg = (value: number) => `${fmt(value, 1)}°`;

/** Значение измерения для подписи и списка */
function describe(m: Measurement, viewer: ViewerContext): { value: string; details: string[] } {
  const [a, b, c] = m.points.map((p) => p.point);
  if (m.mode === "distance") {
    const d = viewer.toCad(b).sub(viewer.toCad(a));
    return { value: mm(a.distanceTo(b)), details: [`ΔX ${mm(Math.abs(d.x))}`, `ΔY ${mm(Math.abs(d.y))}`, `ΔZ ${mm(Math.abs(d.z))}`] };
  }
  if (m.mode === "angle") {
    const angle = angleDeg(a, b, c);
    return { value: angle == null ? t("Точки совпадают") : deg(angle), details: [] };
  }
  const circle = circleThrough(a, b, c);
  if (!circle) return { value: t("Точки на одной прямой"), details: [] };
  const center = viewer.toCad(circle.center);
  return {
    value: `R ${mm(circle.radius)}`,
    details: [`Ø ${mm(circle.radius * 2)}`, t("Центр: {x}; {y}; {z}", { x: fmt(center.x, 2), y: fmt(center.y, 2), z: fmt(center.z, 2) })],
  };
}

/** Точка модели под курсором с привязкой к ближайшей вершине или ребру треугольника */
function pickSnapped(viewer: ViewerContext, clientX: number, clientY: number, snap: boolean): MeasurePoint | null {
  const hit = viewer.pick(clientX, clientY);
  if (!hit) return null;
  const point = hit.point.clone();
  if (!snap || !hit.face) return { point, snap: "surface" };
  const position = viewer.geometry.getAttribute("position");
  const matrix = viewer.mesh.matrixWorld;
  const corners = [hit.face.a, hit.face.b, hit.face.c].map((i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix));
  const rect = viewer.renderer.domElement.getBoundingClientRect();
  const screenDist = (p: THREE.Vector3) => {
    const s = p.clone().project(viewer.camera);
    return Math.hypot((s.x + 1) / 2 * rect.width + rect.left - clientX, (1 - s.y) / 2 * rect.height + rect.top - clientY);
  };
  let best: MeasurePoint | null = null;
  let bestPx = SNAP_PX.vertex;
  for (const corner of corners) {
    const px = screenDist(corner);
    if (px <= bestPx) { best = { point: corner, snap: "vertex" }; bestPx = px; }
  }
  if (best) return best;
  bestPx = SNAP_PX.edge;
  for (let i = 0; i < 3; i++) {
    const onEdge = closestOnSegment(point, corners[i], corners[(i + 1) % 3]);
    const px = screenDist(onEdge);
    if (px <= bestPx) { best = { point: onEdge, snap: "edge" }; bestPx = px; }
  }
  return best ?? { point, snap: "surface" };
}

/** Объекты измерений в сцене (метки, линии, окружность) и подписи в слое поверх холста */
function useMeasureScene(viewer: ViewerContext, measurements: Measurement[], pending: MeasurePoint[], mode: MeasureMode) {
  useEffect(() => {
    const size = viewer.geometry.boundingSphere?.radius ?? 50;
    const group = new THREE.Group();
    group.renderOrder = 999;
    const sphere = new THREE.SphereGeometry(size * 0.012, 12, 8);
    const materials = new Map<number, { dot: THREE.MeshBasicMaterial; line: THREE.LineBasicMaterial }>();
    const mat = (color: number) => {
      if (!materials.has(color)) {
        materials.set(color, {
          dot: new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }),
          line: new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true }),
        });
      }
      return materials.get(color)!;
    };
    const dot = (p: THREE.Vector3, color: number) => {
      const m = new THREE.Mesh(sphere, mat(color).dot);
      m.position.copy(p);
      m.renderOrder = 999;
      group.add(m);
    };
    const line = (points: THREE.Vector3[], color: number) => {
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), mat(color).line);
      l.renderOrder = 999;
      group.add(l);
    };
    const labels: { el: HTMLElement; at: THREE.Vector3 }[] = [];
    const label = (text: string, at: THREE.Vector3, id: number) => {
      const el = document.createElement("div");
      el.className = "absolute left-0 top-0 whitespace-nowrap rounded-md bg-card/95 px-1.5 py-0.5 text-[11px] font-medium text-ink shadow-sm ring-1 ring-line";
      el.dataset.measureLabel = String(id);
      el.textContent = text;
      viewer.overlay.appendChild(el);
      labels.push({ el, at });
    };

    measurements.forEach((m, index) => {
      const pts = m.points.map((p) => p.point);
      pts.forEach((p) => dot(p, COLOR));
      const { value } = describe(m, viewer);
      const text = `${index + 1}: ${value}`;
      if (m.mode === "distance") {
        line(pts, COLOR);
        label(text, pts[0].clone().lerp(pts[1], 0.5), m.id);
      } else if (m.mode === "angle") {
        line(pts, COLOR);
        label(text, pts[1], m.id);
      } else {
        const circle = circleThrough(pts[0], pts[1], pts[2]);
        if (circle) {
          line(circlePoints(circle.center, circle.radius, circle.normal), COLOR);
          line([circle.center, pts[0]], COLOR);
          dot(circle.center, COLOR);
          label(text, circle.center.clone().lerp(pts[0], 0.5), m.id);
        } else label(text, pts[1], m.id);
      }
    });
    pending.forEach((p) => dot(p.point, PENDING_COLOR));
    if (pending.length > 1 && mode !== "radius") line(pending.map((p) => p.point), PENDING_COLOR);
    viewer.scene.add(group);

    const v = new THREE.Vector3();
    const place = () => {
      const w = viewer.overlay.clientWidth;
      const h = viewer.overlay.clientHeight;
      // Подписи не должны перекрываться:
      // для каждой ищем ближайшее свободное место, пробуя сдвиги поочерёдно вверх и вниз
      const GAP = 4;
      const placed: { x: number; y: number; w: number; h: number }[] = [];
      const collides = (x: number, y: number, bw: number, bh: number) =>
        placed.some((r) => x < r.x + r.w + GAP && x + bw + GAP > r.x && y < r.y + r.h + GAP && y + bh + GAP > r.y);
      for (const { el, at } of labels) {
        v.copy(at).project(viewer.camera);
        const visible = v.z < 1 && Math.abs(v.x) <= 1.1 && Math.abs(v.y) <= 1.1;
        el.style.display = visible ? "" : "none";
        if (!visible) continue;
        const bw = el.offsetWidth;
        const bh = el.offsetHeight;
        const x = Math.min(Math.max(((v.x + 1) / 2) * w - bw / 2, 0), Math.max(w - bw, 0));
        const y0 = ((1 - v.y) / 2) * h - bh * 1.3;
        const step = bh + GAP;
        let y = y0;
        const free = (yy: number) => yy >= 0 && yy + bh <= h && !collides(x, yy, bw, bh);
        for (let k = 1; k <= 2 * placed.length + 2 && !free(y); k++) {
          y = y0 + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * step;
        }
        if (!free(y)) y = Math.max(...placed.map((r) => r.y + r.h), y0) + GAP;
        placed.push({ x, y, w: bw, h: bh });
        el.style.transform = `translate(${x}px, ${y}px)`;
      }
    };
    place();
    const off = viewer.onFrame(place);
    return () => {
      off();
      labels.forEach(({ el }) => el.remove());
      viewer.scene.remove(group);
      group.traverse((o) => { if (o instanceof THREE.Line) o.geometry.dispose(); });
      sphere.dispose();
      materials.forEach(({ dot: d, line: l }) => { d.dispose(); l.dispose(); });
    };
  }, [viewer, measurements, pending, mode]);
}

/** T119: измерения расстояния, угла и радиуса по точкам модели */
export default function MeasurePanel({ viewer, model }: StudioToolProps) {
  const [mode, setMode] = useToolState<MeasureMode>(model, "measure.mode", "distance");
  const [snap, setSnap] = useToolState(model, "measure.snap", true);
  const [pending, setPending] = useState<MeasurePoint[]>([]);
  const [measurements, setMeasurements] = useToolState<Measurement[]>(model, "measure.list", []);
  const [hover, setHover] = useState<SnapKind | null>(null);
  const state = useRef({ mode, snap, pending });
  useEffect(() => { state.current = { mode, snap, pending }; }, [mode, snap, pending]);

  useMeasureScene(viewer, measurements, pending, mode);

  // Щелчок по модели (без перетаскивания) добавляет точку; наведение показывает точку привязки
  useEffect(() => {
    const canvas = viewer.renderer.domElement;
    const size = viewer.geometry.boundingSphere?.radius ?? 50;
    const cursorMaterial = new THREE.MeshBasicMaterial({ color: PENDING_COLOR, depthTest: false, transparent: true, opacity: 0.85 });
    const cursor = new THREE.Mesh(new THREE.SphereGeometry(size * 0.01, 12, 8), cursorMaterial);
    cursor.renderOrder = 1000;
    cursor.visible = false;
    viewer.scene.add(cursor);
    let down: { x: number; y: number } | null = null;
    let frame = 0;
    const onDown = (e: PointerEvent) => { down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null; };
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > CLICK_PX) return;
      down = null;
      const picked = pickSnapped(viewer, e.clientX, e.clientY, state.current.snap);
      if (!picked) return;
      const need = POINTS_NEEDED[state.current.mode];
      const points = [...state.current.pending, picked];
      const done = points.length >= need;
      state.current.pending = done ? [] : points;
      setPending(state.current.pending);
      if (done) {
        setMeasurements((list) => [...list, { id: list.reduce((m, x) => Math.max(m, x.id), 0) + 1, mode: state.current.mode, points }]);
      }
    };
    const onMove = (e: PointerEvent) => {
      if (e.buttons) { cursor.visible = false; return; }
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const picked = pickSnapped(viewer, e.clientX, e.clientY, state.current.snap);
        cursor.visible = Boolean(picked);
        if (picked) cursor.position.copy(picked.point);
        setHover(picked?.snap ?? null);
      });
    };
    const onLeave = () => { cursor.visible = false; setHover(null); };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerleave", onLeave);
    canvas.classList.add("cursor-crosshair");
    return () => {
      cancelAnimationFrame(frame);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.classList.remove("cursor-crosshair");
      viewer.scene.remove(cursor);
      cursor.geometry.dispose();
      cursorMaterial.dispose();
    };
  }, [viewer, setMeasurements]);

  const current = MODES.find((m) => m.id === mode)!;
  const need = POINTS_NEEDED[mode];
  const rows = measurements.map((m, i) => ({ m, i, ...describe(m, viewer) }));

  return (
    <div className="space-y-4 text-sm" data-measure-panel>
      <div role="radiogroup" aria-label={t("Что измерять")} className="grid grid-cols-3 gap-1 rounded-xl bg-panel-2 p-1">
        {MODES.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} data-measure-mode={m.id}
            onClick={() => { setMode(m.id); setPending([]); }}
            className={`rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${mode === m.id ? "bg-card text-ink shadow-sm ring-1 ring-line" : "text-ink-2 hover:text-ink"}`}>
            {t(m.label)}
          </button>
        ))}
      </div>

      <div className="rounded-xl bg-accent-soft px-3 py-2 text-[13px] text-accent-text" data-measure-hint aria-live="polite">
        <p>{t(current.hint)}</p>
        <p className="mt-0.5 text-xs opacity-80">
          {t("Точка {n} из {total}", { n: Math.min(pending.length + 1, need), total: need })}
          {hover && <> · {t("привязка: {kind}", { kind: t(SNAP_LABEL[hover]) })}</>}
        </p>
      </div>

      <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink">
        <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} className="h-4 w-4 accent-[var(--color-accent-strong)]" />
        {t("Привязка к вершинам и рёбрам")}
      </label>

      {pending.length > 0 && (
        <button type="button" onClick={() => setPending([])} className="text-xs font-medium text-accent-text hover:underline">
          {t("Отменить незавершённое измерение")}
        </button>
      )}

      {rows.length === 0 ? (
        <p className="text-[13px] text-muted">{t("Измерений пока нет. Вращайте модель перетаскиванием, точки ставьте щелчком.")}</p>
      ) : (
        <ul className="space-y-2">
          {rows.map(({ m, i, value, details }) => (
            <li key={m.id} data-measure-result={m.mode} className="flex items-start gap-2 rounded-xl bg-panel-2 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted">{i + 1}. {t(MODE_TITLE[m.mode])}</p>
                <p className="font-medium text-ink" data-measure-value>{value}</p>
                {details.length > 0 && <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-ink-2">{details.map((d) => <span key={d} className="whitespace-nowrap">{d}</span>)}</p>}
              </div>
              <button type="button" onClick={() => setMeasurements((list) => list.filter((x) => x.id !== m.id))}
                aria-label={t("Удалить измерение {n}", { n: i + 1 })}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-panel-3">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {rows.length > 1 && (
        <button type="button" onClick={() => setMeasurements([])} className="text-xs font-medium text-danger hover:underline">
          {t("Удалить все измерения")}
        </button>
      )}
      <p className="text-xs text-muted">{t("Координаты и размеры — в миллиметрах, в системе координат исходного файла (Z вверх).")}</p>
    </div>
  );
}
