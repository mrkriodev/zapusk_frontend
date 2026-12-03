import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { ArrowLeftRight } from "lucide-react";
import { getLocale, t } from "../../../i18n/i18n";
import type { StudioToolProps, ViewerContext } from "../types";
import { useToolState } from "../toolState";
import { extentAlong, normalFromAngles, planeBasis, sliceMesh, type Section } from "./sectionMath";

type Axis = "x" | "y" | "z" | "free";
const AXES: { id: Axis; label: string }[] = [
  { id: "x", label: "X" },
  { id: "y", label: "Y" },
  { id: "z", label: "Z" },
  { id: "free", label: "Произвольная" },
];
const CAP_COLOR = 0xe5484d;
const CONTOUR_COLOR = 0x7a1d20;

const fmt = (value: number, digits = 1) =>
  value.toLocaleString(getLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Нормаль сечения в системе CAD */
function cadNormal(axis: Axis, tilt: number, turn: number): THREE.Vector3 {
  if (axis === "x") return new THREE.Vector3(1, 0, 0);
  if (axis === "y") return new THREE.Vector3(0, 1, 0);
  if (axis === "z") return new THREE.Vector3(0, 0, 1);
  return normalFromAngles(tilt, turn);
}

/** Направление CAD → сцена (без сдвига): (x, y, z) → (x, z, −y) */
const dirToScene = (n: THREE.Vector3) => new THREE.Vector3(n.x, n.z, -n.y).normalize();

/** Вершины модели в координатах CAD (для диапазона ползунка) — один раз на модель */
function useCadPositions(viewer: ViewerContext) {
  return useMemo(() => {
    const geometry = viewer.geometry.index ? viewer.geometry.toNonIndexed() : viewer.geometry;
    const scenePos = geometry.getAttribute("position").array as ArrayLike<number>;
    const cad = new Float32Array(scenePos.length);
    const v = new THREE.Vector3();
    for (let i = 0; i < scenePos.length; i += 3) {
      viewer.toCad(v.set(scenePos[i], scenePos[i + 1], scenePos[i + 2])).toArray(cad, i);
    }
    return cad;
  }, [viewer]);
}

/**
 * Заливка среза через трафарет: задние грани +1, передние −1 (с той же плоскостью отсечения),
 * плоскость-крышка рисуется там, где счётчик ≠ 0, — то есть внутри материала.
 */
function useSectionScene(viewer: ViewerContext, plane: THREE.Plane | null, section: Section | null, showCap: boolean) {
  useEffect(() => {
    if (!plane) return;
    viewer.setClipping([plane]);
    const group = new THREE.Group();
    const base = { depthWrite: false, depthTest: false, colorWrite: false, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, clippingPlanes: [plane] };
    const back = new THREE.MeshBasicMaterial({ ...base, side: THREE.BackSide, stencilFail: THREE.IncrementWrapStencilOp, stencilZFail: THREE.IncrementWrapStencilOp, stencilZPass: THREE.IncrementWrapStencilOp });
    const front = new THREE.MeshBasicMaterial({ ...base, side: THREE.FrontSide, stencilFail: THREE.DecrementWrapStencilOp, stencilZFail: THREE.DecrementWrapStencilOp, stencilZPass: THREE.DecrementWrapStencilOp });
    const backMesh = new THREE.Mesh(viewer.geometry, back);
    const frontMesh = new THREE.Mesh(viewer.geometry, front);
    backMesh.renderOrder = 1;
    frontMesh.renderOrder = 1;
    const size = (viewer.geometry.boundingSphere?.radius ?? 50) * 4;
    const capMaterial = new THREE.MeshStandardMaterial({
      color: CAP_COLOR, metalness: 0.1, roughness: 0.75, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
      stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc,
      stencilFail: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilZPass: THREE.ReplaceStencilOp,
    });
    const cap = new THREE.Mesh(new THREE.PlaneGeometry(size, size), capMaterial);
    cap.renderOrder = 2;
    plane.coplanarPoint(cap.position);
    cap.lookAt(cap.position.clone().sub(plane.normal));
    cap.onAfterRender = (renderer) => renderer.clearStencil();
    if (showCap) group.add(backMesh, frontMesh, cap);
    let contour: THREE.LineSegments | null = null;
    if (section && section.segments.length) {
      contour = new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(section.segments),
        new THREE.LineBasicMaterial({ color: CONTOUR_COLOR }),
      );
      contour.renderOrder = 3;
      group.add(contour);
    }
    viewer.scene.add(group);
    return () => {
      viewer.scene.remove(group);
      back.dispose();
      front.dispose();
      capMaterial.dispose();
      cap.geometry.dispose();
      if (contour) {
        contour.geometry.dispose();
        (contour.material as THREE.Material).dispose();
      }
    };
  }, [viewer, plane, section, showCap]);

  // Закрыли инструмент — модель снова целиком
  useEffect(() => () => viewer.setClipping([]), [viewer]);
}

/** T120: сечение модели плоскостью */
export default function SectionPanel({ viewer, model }: StudioToolProps) {
  const [axis, setAxis] = useToolState<Axis>(model, "section.axis", "z");
  const [tilt, setTilt] = useToolState(model, "section.tilt", 45);
  const [turn, setTurn] = useToolState(model, "section.turn", 0);
  const [flip, setFlip] = useToolState(model, "section.flip", false);
  const [showCap, setShowCap] = useToolState(model, "section.showCap", true);
  const cadPositions = useCadPositions(viewer);
  const n = useMemo(() => cadNormal(axis, tilt, turn), [axis, tilt, turn]);
  const range = useMemo(() => extentAlong(cadPositions, n), [cadPositions, n]);
  // Сдвиг — доля диапазона (0…1), чтобы при смене оси плоскость оставалась внутри модели
  const [fraction, setFraction] = useToolState(model, "section.fraction", 0.5);
  const offset = range.min + (range.max - range.min) * fraction;
  const span = range.max - range.min;

  const section = useMemo(() => {
    // Сечение в CAD: те же вершины, та же плоскость
    const basis = planeBasis(n);
    return sliceMesh(cadPositions, n, offset, basis);
  }, [cadPositions, n, offset]);

  // Сечение в сцене: контур переводим из CAD, плоскость отсечения оставляет сторону «до плоскости» (или после — flip)
  const scene = useMemo(() => {
    const sceneN = dirToScene(n);
    const point = viewer.fromCad(n.clone().multiplyScalar(offset));
    const keep = flip ? sceneN : sceneN.clone().negate();
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(keep, point);
    const segments = section.segments.map((p) => viewer.fromCad(p));
    return { plane, section: { ...section, segments } };
  }, [viewer, n, offset, flip, section]);

  useSectionScene(viewer, scene.plane, scene.section, showCap);

  const sizeU = section.bounds ? section.bounds.max.x - section.bounds.min.x : 0;
  const sizeV = section.bounds ? section.bounds.max.y - section.bounds.min.y : 0;
  const area = Math.abs(section.area);
  const cadLabel = axis === "free"
    ? t("n = ({x}; {y}; {z})", { x: fmt(n.x, 3), y: fmt(n.y, 3), z: fmt(n.z, 3) })
    : `${axis.toUpperCase()} = ${fmt(offset, 1)} ${t("мм")}`;

  return (
    <div className="space-y-4 text-sm" data-section-panel>
      <div>
        <p className="mb-1.5 text-xs text-muted">{t("Плоскость сечения")}</p>
        <div role="radiogroup" aria-label={t("Плоскость сечения")} className="grid grid-cols-[1fr_1fr_1fr_2.2fr] gap-1 rounded-xl bg-panel-2 p-1">
          {AXES.map((a) => (
            <button key={a.id} type="button" role="radio" aria-checked={axis === a.id} data-section-axis={a.id}
              onClick={() => { setAxis(a.id); setFraction(0.5); }}
              className={`rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${axis === a.id ? "bg-card text-ink shadow-sm ring-1 ring-line" : "text-ink-2 hover:text-ink"}`}>
              {a.id === "free" ? t(a.label) : a.label}
            </button>
          ))}
        </div>
        {axis !== "free" && <p className="mt-1 text-xs text-muted">{t("Плоскость перпендикулярна оси {axis} исходного файла", { axis: axis.toUpperCase() })}</p>}
      </div>

      {axis === "free" && (
        <div className="space-y-3">
          <Slider label={t("Наклон от оси Z")} value={tilt} min={0} max={180} step={1} unit="°" onChange={setTilt} id="tilt" />
          <Slider label={t("Поворот вокруг Z")} value={turn} min={0} max={359} step={1} unit="°" onChange={setTurn} id="turn" />
        </div>
      )}

      <Slider label={t("Положение плоскости")} value={span > 0 ? Number(offset.toFixed(2)) : 0} min={Number(range.min.toFixed(2))} max={Number(range.max.toFixed(2))}
        step={span > 0 ? Math.max(span / 1000, 0.01) : 0.01} unit={t("мм")} id="offset"
        onChange={(value) => setFraction(span > 0 ? Math.min(1, Math.max(0, (value - range.min) / span)) : 0.5)} />

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setFlip((f) => !f)} data-section-flip aria-pressed={flip}
          className="flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-xs font-medium text-ink ring-1 ring-line hover:bg-panel-2">
          <ArrowLeftRight className="h-3.5 w-3.5" />{t("Другая сторона")}
        </button>
        <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink">
          <input type="checkbox" checked={showCap} onChange={(e) => setShowCap(e.target.checked)} className="h-4 w-4 accent-[var(--color-accent-strong)]" />
          {t("Заливка среза")}
        </label>
      </div>

      <dl className="space-y-1.5 rounded-xl bg-panel-2 px-3 py-2.5 text-[13px]" data-section-result>
        <Row label={t("Плоскость")} value={cadLabel} />
        <Row label={t("Площадь сечения")} value={section.segments.length ? t("{value} мм²", { value: fmt(area, 1) }) : "—"} testId="area" />
        <Row label={t("Габариты сечения")} value={section.bounds ? t("{a} × {b} мм", { a: fmt(sizeU, 1), b: fmt(sizeV, 1) }) : "—"} testId="bounds" />
      </dl>
      {!section.segments.length && <p className="text-xs text-muted">{t("Плоскость не пересекает модель.")}</p>}
      <p className="text-xs text-muted">{t("Площадь — по контуру сечения сетки STL; для незамкнутой сетки значение приблизительное.")}</p>
    </div>
  );
}

function Row({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium text-ink" data-section-value={testId}>{value}</dd>
    </div>
  );
}

function Slider({ label, value, min, max, step, unit, onChange, id }: {
  label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void; id: string;
}) {
  const inputId = `section-${id}`;
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <label htmlFor={inputId} className="text-xs text-muted">{label}</label>
        <span className="flex items-baseline gap-1">
          <input type="number" value={value} min={min} max={max} step={step} aria-label={t("{label}, значение", { label })}
            onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v))); }}
            className="w-20 rounded-md bg-card px-1.5 py-0.5 text-right text-xs text-ink ring-1 ring-line" data-section-input={id} />
          <span className="text-xs text-muted">{unit}</span>
        </span>
      </div>
      <input id={inputId} type="range" value={value} min={min} max={max} step={step} data-section-range={id}
        onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--color-accent-strong)]" />
    </div>
  );
}
